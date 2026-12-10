
import db from "../database.js";


// ======================================================
// UTILIDADES
// ======================================================

function redondear(valor) {
    return Math.round(
        (Number(valor || 0) + Number.EPSILON) * 100
    ) / 100;
}


function normalizarUsuarios(ids) {

    if (!Array.isArray(ids)) {
        throw new Error("Seleccioná los empleados de la liquidación.");
    }

    const usuariosIds = [
        ...new Set(ids.map(Number))
    ];

    if (
        usuariosIds.length === 0 ||
        usuariosIds.some(id =>
            !Number.isInteger(id) || id <= 0
        )
    ) {
        throw new Error("La selección de empleados no es válida.");
    }

    return usuariosIds;
}


function prepararFiltroUsuarios(usuariosIds) {

    const parametros = {};

    const placeholders = usuariosIds.map((id, indice) => {
        const nombre = `usuario${indice}`;
        parametros[nombre] = id;
        return `@${nombre}`;
    });

    return {
        sql: placeholders.join(", "),
        parametros
    };
}


// ======================================================
// DATOS DE LIQUIDACIÓN
// ======================================================

function consultarDatosLiquidacion({
    usuariosIds,
    desde,
    hasta
}) {

    const filtro = prepararFiltroUsuarios(usuariosIds);

    const parametros = {
        desde,
        hasta,
        ...filtro.parametros
    };


    const usuarios = db.prepare(`
        SELECT
            id,
            nombre
        FROM usuarios
        WHERE id IN (${filtro.sql})
        ORDER BY nombre COLLATE NOCASE
    `).all(parametros);


    if (usuarios.length !== usuariosIds.length) {
        throw new Error(
            "Uno o más empleados seleccionados ya no existen."
        );
    }


    // --------------------------------------------------
    // RESUMEN POR EMPLEADO
    // --------------------------------------------------

    const ventasPorUsuario = db.prepare(`
        SELECT
            usuario_id,

            ROUND(
                COALESCE(SUM(total), 0),
                2
            ) AS facturacion

        FROM ventas

        WHERE
            estado = 'ACTIVA'
            AND usuario_id IN (${filtro.sql})
            AND fecha >= @desde
            AND fecha < @hasta

        GROUP BY usuario_id
    `).all(parametros);


    const costosPorUsuario = db.prepare(`
        SELECT
            v.usuario_id,

            ROUND(
                COALESCE(SUM(d.costo_total), 0),
                2
            ) AS costo_total,

            ROUND(
                COALESCE(SUM(d.margen_bruto), 0),
                2
            ) AS margen_bruto

        FROM ventas_detalle_productos d

        INNER JOIN ventas v
            ON v.id = d.venta_id

        WHERE
            v.estado = 'ACTIVA'
            AND d.estado = 'ACTIVA'
            AND v.usuario_id IN (${filtro.sql})
            AND v.fecha >= @desde
            AND v.fecha < @hasta
            AND d.fecha >= @desde
            AND d.fecha < @hasta

        GROUP BY v.usuario_id
    `).all(parametros);


    const actividadPorUsuario = db.prepare(`
        SELECT
            usuario_id,

            COUNT(
                DISTINCT date(fecha, 'localtime')
            ) AS dias_actividad

        FROM auditoria

        WHERE
            usuario_id IN (${filtro.sql})
            AND fecha >= @desde
            AND fecha < @hasta
            AND modulo NOT IN (
                'REPORTES',
                'USUARIOS'
            )

        GROUP BY usuario_id
    `).all(parametros);


    const ventasMap = new Map(
        ventasPorUsuario.map(item => [
            Number(item.usuario_id),
            Number(item.facturacion) || 0
        ])
    );

    const costosMap = new Map(
        costosPorUsuario.map(item => [
            Number(item.usuario_id),
            item
        ])
    );

    const actividadMap = new Map(
        actividadPorUsuario.map(item => [
            Number(item.usuario_id),
            Number(item.dias_actividad) || 0
        ])
    );


    const empleados = usuarios.map(usuario => {

        const costos = costosMap.get(usuario.id) || {};

        return {
            usuarioId: usuario.id,
            usuarioNombre: usuario.nombre,

            diasActividad:
                actividadMap.get(usuario.id) || 0,

            facturacionTotal:
                redondear(ventasMap.get(usuario.id) || 0),

            costoTotal:
                redondear(costos.costo_total || 0),

            margenBrutoTotal:
                redondear(costos.margen_bruto || 0)
        };

    });


    // --------------------------------------------------
    // CATEGORÍAS
    // --------------------------------------------------

    const categoriasConVentas = db.prepare(`
        SELECT
            COALESCE(d.categoria_id, 0)
                AS categoria_id,

            COALESCE(
                NULLIF(TRIM(d.categoria_nombre), ''),
                'Sin categoría'
            ) AS categoria_nombre,

            ROUND(
                COALESCE(SUM(d.facturacion), 0),
                2
            ) AS facturacion,

            ROUND(
                COALESCE(SUM(d.costo_total), 0),
                2
            ) AS costo_total,

            ROUND(
                COALESCE(SUM(d.margen_bruto), 0),
                2
            ) AS margen_bruto

        FROM ventas_detalle_productos d

        INNER JOIN ventas v
            ON v.id = d.venta_id

        WHERE
            v.estado = 'ACTIVA'
            AND d.estado = 'ACTIVA'
            AND v.usuario_id IN (${filtro.sql})
            AND v.fecha >= @desde
            AND v.fecha < @hasta
            AND d.fecha >= @desde
            AND d.fecha < @hasta

        GROUP BY
            COALESCE(d.categoria_id, 0),
            COALESCE(
                NULLIF(TRIM(d.categoria_nombre), ''),
                'Sin categoría'
            )

        ORDER BY categoria_nombre COLLATE NOCASE
    `).all(parametros);


    const categoriasActivas = db.prepare(`
        SELECT
            id,
            nombre
        FROM categorias
        WHERE activo = 1
        ORDER BY nombre COLLATE NOCASE
    `).all();


    // Se conservan categorías históricas aunque actualmente
    // estén inactivas o hayan sido eliminadas.

    const categoriasMap = new Map();


    for (const categoria of categoriasActivas) {

        categoriasMap.set(Number(categoria.id), {
            categoriaId: Number(categoria.id),
            categoria: categoria.nombre,
            facturacion: 0,
            costoTotal: 0,
            margenBruto: 0
        });

    }


    for (const categoria of categoriasConVentas) {

        const id = Number(categoria.categoria_id);

        categoriasMap.set(id, {
            categoriaId: id,
            categoria: categoria.categoria_nombre,

            facturacion:
                redondear(categoria.facturacion),

            costoTotal:
                redondear(categoria.costo_total),

            margenBruto:
                redondear(categoria.margen_bruto)
        });

    }


    const categorias = [
        ...categoriasMap.values()
    ].sort((a, b) =>
        a.categoria.localeCompare(
            b.categoria,
            "es"
        )
    );


    const facturacionTotal = redondear(
        empleados.reduce(
            (total, empleado) =>
                total + empleado.facturacionTotal,
            0
        )
    );

    const costoTotal = redondear(
        empleados.reduce(
            (total, empleado) =>
                total + empleado.costoTotal,
            0
        )
    );

    const margenBrutoTotal = redondear(
        empleados.reduce(
            (total, empleado) =>
                total + empleado.margenBrutoTotal,
            0
        )
    );


    return {
        periodo: {
            desde,
            hasta
        },

        empleados,

        resumen: {
            facturacionTotal,
            costoTotal,
            margenBrutoTotal
        },

        categorias
    };

}


// ======================================================
// PREVISUALIZAR
// ======================================================

export function obtenerDatosLiquidacion({
    usuariosIds,
    desde,
    hasta
}) {

    const ids = normalizarUsuarios(usuariosIds);

    return consultarDatosLiquidacion({
        usuariosIds: ids,
        desde,
        hasta
    });

}


// ======================================================
// INSERTS
// ======================================================

const crearPeriodoStmt = db.prepare(`
    INSERT INTO liquidaciones_sueldo_periodos (
        desde,
        hasta,
        facturacion_total,
        costo_total,
        margen_bruto_total,
        observaciones
    )
    VALUES (
        @desde,
        @hasta,
        @facturacionTotal,
        @costoTotal,
        @margenBrutoTotal,
        @observaciones
    )
`);


const crearCategoriaPeriodoStmt = db.prepare(`
    INSERT INTO liquidaciones_sueldo_periodo_categorias (
        periodo_id,
        categoria_id,
        categoria_nombre,
        facturacion,
        costo_total,
        margen_bruto
    )
    VALUES (
        @periodoId,
        @categoriaId,
        @categoriaNombre,
        @facturacion,
        @costoTotal,
        @margenBruto
    )
`);


const crearEmpleadoStmt = db.prepare(`
    INSERT INTO liquidaciones_sueldo (
        periodo_id,
        usuario_id,
        usuario_nombre,
        desde,
        hasta,
        dias_actividad,
        facturacion_total,
        costo_total,
        margen_bruto_total,
        total_liquidacion,
        observaciones
    )
    VALUES (
        @periodoId,
        @usuarioId,
        @usuarioNombre,
        @desde,
        @hasta,
        @diasActividad,
        @facturacionTotal,
        @costoTotal,
        @margenBrutoTotal,
        @totalLiquidacion,
        @observaciones
    )
`);


const crearDetalleStmt = db.prepare(`
    INSERT INTO liquidaciones_sueldo_detalles (
        liquidacion_id,
        concepto,
        porcentaje,
        facturacion_base,
        importe,
        categoria_id,
        categoria_nombre,
        margen_bruto_base
    )
    VALUES (
        @liquidacionId,
        @concepto,
        @porcentaje,
        @facturacionBase,
        @importe,
        @categoriaId,
        @categoriaNombre,
        @margenBrutoBase
    )
`);


// ======================================================
// REGISTRAR LIQUIDACIÓN
// ======================================================

const guardarLiquidacionTransaction = db.transaction(datos => {

    const usuariosIds = normalizarUsuarios(
        datos.empleados?.map(item => item.usuario_id)
    );

    const empleadosEntrada = datos.empleados;

    if (
        !Array.isArray(empleadosEntrada) ||
        empleadosEntrada.length !== usuariosIds.length
    ) {
        throw new Error(
            "La lista de empleados de la liquidación no es válida."
        );
    }


    const datosActuales = consultarDatosLiquidacion({
        usuariosIds,
        desde: datos.desde,
        hasta: datos.hasta
    });


    const categoriasMap = new Map(
        datosActuales.categorias.map(categoria => [
            categoria.categoriaId,
            categoria
        ])
    );


    // --------------------------------------------------
    // VALIDAR PORCENTAJES ENTRE TODOS LOS EMPLEADOS
    // --------------------------------------------------

    const porcentajesAcumulados = new Map();

    const empleadosCalculados = [];


    for (const empleadoEntrada of empleadosEntrada) {

        const usuarioId = Number(
            empleadoEntrada.usuario_id
        );

        const empleado = datosActuales.empleados.find(
            item => item.usuarioId === usuarioId
        );

        if (!empleado) {
            throw new Error(
                "No se encontró uno de los empleados seleccionados."
            );
        }


        const porcentajes = empleadoEntrada.porcentajes;

        if (!Array.isArray(porcentajes)) {
            throw new Error(
                `Los porcentajes de ${empleado.usuarioNombre} no son válidos.`
            );
        }


        const categoriasAsignadas = new Set();

        const detalles = [];


        for (const asignacion of porcentajes) {

            const categoriaId = Number(
                asignacion.categoria_id
            );

            const porcentaje = Number(
                asignacion.porcentaje
            );


            if (
                !Number.isInteger(categoriaId) ||
                !categoriasMap.has(categoriaId)
            ) {
                throw new Error(
                    "Se seleccionó una categoría inválida."
                );
            }


            if (categoriasAsignadas.has(categoriaId)) {
                throw new Error(
                    `La categoría está repetida para ${empleado.usuarioNombre}.`
                );
            }

            categoriasAsignadas.add(categoriaId);


            if (
                !Number.isFinite(porcentaje) ||
                porcentaje < 0 ||
                porcentaje > 100
            ) {
                throw new Error(
                    `El porcentaje de ${empleado.usuarioNombre} debe estar entre 0 y 100.`
                );
            }


            const categoria = categoriasMap.get(categoriaId);

            const acumulado =
                (porcentajesAcumulados.get(categoriaId) || 0)
                + porcentaje;


            if (acumulado > 100.000001) {
                throw new Error(
                    `La categoría "${categoria.categoria}" supera el 100% entre los empleados seleccionados.`
                );
            }


            porcentajesAcumulados.set(
                categoriaId,
                acumulado
            );


            const margenBrutoBase = redondear(
                Math.max(0, categoria.margenBruto)
            );


            const importe = redondear(
                margenBrutoBase * porcentaje / 100
            );


            detalles.push({
                categoriaId,
                categoriaNombre: categoria.categoria,

                porcentaje,

                facturacionBase:
                    categoria.facturacion,

                margenBrutoBase,

                importe
            });

        }


        const totalLiquidacion = redondear(
            detalles.reduce(
                (total, detalle) =>
                    total + detalle.importe,
                0
            )
        );


        empleadosCalculados.push({
            ...empleado,
            detalles,
            totalLiquidacion
        });

    }


    // --------------------------------------------------
    // CREAR PERÍODO
    // --------------------------------------------------

    const resultadoPeriodo = crearPeriodoStmt.run({

        desde: datos.desde,
        hasta: datos.hasta,

        facturacionTotal:
            datosActuales.resumen.facturacionTotal,

        costoTotal:
            datosActuales.resumen.costoTotal,

        margenBrutoTotal:
            datosActuales.resumen.margenBrutoTotal,

        observaciones:
            datos.observaciones
                ? String(datos.observaciones).trim()
                : null

    });


    const periodoId = Number(
        resultadoPeriodo.lastInsertRowid
    );


    // --------------------------------------------------
    // GUARDAR FOTOGRAFÍA DE CATEGORÍAS
    // --------------------------------------------------

    for (const categoria of datosActuales.categorias) {

        crearCategoriaPeriodoStmt.run({

            periodoId,

            categoriaId:
                categoria.categoriaId || null,

            categoriaNombre:
                categoria.categoria,

            facturacion:
                categoria.facturacion,

            costoTotal:
                categoria.costoTotal,

            margenBruto:
                categoria.margenBruto

        });

    }


    // --------------------------------------------------
    // GUARDAR EMPLEADOS Y SUS DETALLES
    // --------------------------------------------------

    const empleadosGuardados = [];


    for (const empleado of empleadosCalculados) {

        const resultadoEmpleado = crearEmpleadoStmt.run({

            periodoId,

            usuarioId: empleado.usuarioId,

            usuarioNombre: empleado.usuarioNombre,

            desde: datos.desde,
            hasta: datos.hasta,

            diasActividad:
                empleado.diasActividad,

            facturacionTotal:
                empleado.facturacionTotal,

            costoTotal:
                empleado.costoTotal,

            margenBrutoTotal:
                empleado.margenBrutoTotal,

            totalLiquidacion:
                empleado.totalLiquidacion,

            observaciones: null

        });


        const liquidacionId = Number(
            resultadoEmpleado.lastInsertRowid
        );


        for (const detalle of empleado.detalles) {

            crearDetalleStmt.run({

                liquidacionId,

                concepto:
                    detalle.categoriaNombre,

                porcentaje:
                    detalle.porcentaje,

                facturacionBase:
                    detalle.facturacionBase,

                importe:
                    detalle.importe,

                categoriaId:
                    detalle.categoriaId || null,

                categoriaNombre:
                    detalle.categoriaNombre,

                margenBrutoBase:
                    detalle.margenBrutoBase

            });

        }


        empleadosGuardados.push({
            id: liquidacionId,
            usuarioId: empleado.usuarioId,
            usuarioNombre: empleado.usuarioNombre,
            diasActividad: empleado.diasActividad,
            facturacionTotal: empleado.facturacionTotal,
            costoTotal: empleado.costoTotal,
            margenBrutoTotal: empleado.margenBrutoTotal,
            totalLiquidacion: empleado.totalLiquidacion
        });

    }


    const totalLiquidacion = redondear(
        empleadosGuardados.reduce(
            (total, empleado) =>
                total + empleado.totalLiquidacion,
            0
        )
    );


    return {
        periodoId,

        desde: datos.desde,
        hasta: datos.hasta,

        resumen: datosActuales.resumen,

        empleados: empleadosGuardados,

        totalLiquidacion
    };

});


export function registrarLiquidacion(datos) {
    return guardarLiquidacionTransaction(datos);
}


// ======================================================
// HISTORIAL
// ======================================================

const periodosHistorialStmt = db.prepare(`
    SELECT
        p.*

    FROM liquidaciones_sueldo_periodos p

    WHERE
        (
            @usuarioId IS NULL

            OR EXISTS (
                SELECT 1
                FROM liquidaciones_sueldo l
                WHERE
                    l.periodo_id = p.id
                    AND l.usuario_id = @usuarioId
            )
        )

    ORDER BY
        p.fecha_registro DESC,
        p.id DESC
`);


const empleadosPeriodoHistorialStmt = db.prepare(`
    SELECT
        id,
        usuario_id,
        usuario_nombre,
        desde,
        hasta,
        dias_actividad,
        facturacion_total,
        costo_total,
        margen_bruto_total,
        total_liquidacion

    FROM liquidaciones_sueldo

    WHERE periodo_id = ?

    ORDER BY usuario_nombre COLLATE NOCASE
`);


const categoriasPeriodoHistorialStmt = db.prepare(`
    SELECT
        categoria_id,
        categoria_nombre,
        facturacion,
        costo_total,
        margen_bruto

    FROM liquidaciones_sueldo_periodo_categorias

    WHERE periodo_id = ?

    ORDER BY categoria_nombre COLLATE NOCASE
`);


const detallesHistorialStmt = db.prepare(`
    SELECT
        id,
        concepto,
        porcentaje,
        facturacion_base,
        importe,
        categoria_id,
        categoria_nombre,
        margen_bruto_base

    FROM liquidaciones_sueldo_detalles

    WHERE liquidacion_id = ?

    ORDER BY id
`);


const categoriasLegacyHistorialStmt = db.prepare(`
    SELECT
        categoria_id,
        categoria_nombre

    FROM liquidaciones_sueldo_detalle_categorias

    WHERE detalle_id = ?

    ORDER BY id
`);


const liquidacionesLegacyStmt = db.prepare(`
    SELECT
        id,
        usuario_id,
        usuario_nombre,
        desde,
        hasta,
        dias_actividad,
        facturacion_total,
        total_liquidacion,
        fecha_registro,
        observaciones

    FROM liquidaciones_sueldo

    WHERE
        periodo_id IS NULL
        AND (
            @usuarioId IS NULL
            OR usuario_id = @usuarioId
        )

    ORDER BY
        fecha_registro DESC,
        id DESC
`);


function obtenerDetallesHistorial(liquidacion) {

    return detallesHistorialStmt
        .all(liquidacion.id)
        .map(detalle => ({

            ...detalle,

            categorias:
                detalle.categoria_nombre
                    ? [{
                        categoria_id: detalle.categoria_id,
                        categoria_nombre: detalle.categoria_nombre
                    }]
                    : categoriasLegacyHistorialStmt.all(
                        detalle.id
                    )

        }));

}


export function listarLiquidaciones({
    usuarioId = null
} = {}) {

    const periodos = periodosHistorialStmt.all({
        usuarioId
    });


    const historialPeriodos = periodos.map(periodo => {

        const empleados = empleadosPeriodoHistorialStmt
            .all(periodo.id)
            .map(empleado => ({
                ...empleado,
                detalles: obtenerDetallesHistorial(empleado)
            }));


        return {
            tipo: "PERIODO",

            ...periodo,

            categorias:
                categoriasPeriodoHistorialStmt.all(
                    periodo.id
                ),

            empleados,

            totalLiquidacion: redondear(
                empleados.reduce(
                    (total, empleado) =>
                        total + Number(empleado.total_liquidacion || 0),
                    0
                )
            )

        };

    });


    const legacy = liquidacionesLegacyStmt.all({
        usuarioId
    }).map(liquidacion => ({
        tipo: "LEGACY",

        ...liquidacion,

        detalles:
            obtenerDetallesHistorial(liquidacion)

    }));


    return [
        ...historialPeriodos,
        ...legacy
    ].sort((a, b) =>
        String(b.fecha_registro || "")
            .localeCompare(
                String(a.fecha_registro || "")
            )
    );

}
