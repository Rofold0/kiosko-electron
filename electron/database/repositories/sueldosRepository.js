
import db from "../database.js";


// ------------------------------------------
// CONSULTAS
// ------------------------------------------

const usuarioStmt = db.prepare(`
    SELECT
        id,
        nombre
    FROM usuarios
    WHERE id = ?
`);


const facturacionTotalStmt = db.prepare(`
    SELECT
        ROUND(
            COALESCE(SUM(total), 0),
            2
        ) AS facturacion
    FROM ventas
    WHERE
        estado = 'ACTIVA'
        AND usuario_id = @usuarioId
        AND fecha >= @desde
        AND fecha < @hasta
`);


const actividadStmt = db.prepare(`
    SELECT
        COUNT(DISTINCT date(fecha, 'localtime'))
            AS dias_actividad
    FROM auditoria
    WHERE
        usuario_id = @usuarioId
        AND fecha >= @desde
        AND fecha < @hasta
        AND modulo NOT IN (
            'REPORTES',
            'USUARIOS'
        )
`);


const categoriasFacturacionStmt = db.prepare(`
    SELECT
        COALESCE(d.categoria_id, 0)
            AS categoria_id,

        COALESCE(
            d.categoria_nombre,
            'Sin categoría'
        ) AS categoria_nombre,

        ROUND(
            COALESCE(SUM(d.facturacion), 0),
            2
        ) AS facturacion

    FROM ventas_detalle_productos d

    INNER JOIN ventas v
        ON v.id = d.venta_id

    WHERE
        v.estado = 'ACTIVA'
        AND d.estado = 'ACTIVA'
        AND v.usuario_id = @usuarioId
        AND v.fecha >= @desde
        AND v.fecha < @hasta
        AND d.fecha >= @desde
        AND d.fecha < @hasta

    GROUP BY
        d.categoria_id,
        d.categoria_nombre

    ORDER BY
        categoria_nombre COLLATE NOCASE
`);


const categoriasDisponiblesStmt = db.prepare(`
    SELECT
        id,
        nombre
    FROM categorias
    WHERE activo = 1
    ORDER BY nombre COLLATE NOCASE
`);


// ------------------------------------------
// INSERTS
// ------------------------------------------

const crearLiquidacionStmt = db.prepare(`
    INSERT INTO liquidaciones_sueldo (
        usuario_id,
        usuario_nombre,
        desde,
        hasta,
        dias_actividad,
        facturacion_total,
        total_liquidacion,
        observaciones
    )
    VALUES (
        @usuarioId,
        @usuarioNombre,
        @desde,
        @hasta,
        @diasActividad,
        @facturacionTotal,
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
        importe
    )
    VALUES (
        @liquidacionId,
        @concepto,
        @porcentaje,
        @facturacionBase,
        @importe
    )
`);


const crearCategoriaDetalleStmt = db.prepare(`
    INSERT INTO liquidaciones_sueldo_detalle_categorias (
        detalle_id,
        categoria_id,
        categoria_nombre
    )
    VALUES (
        @detalleId,
        @categoriaId,
        @categoriaNombre
    )
`);


// ------------------------------------------
// HISTORIAL
// ------------------------------------------

const historialStmt = db.prepare(`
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
        (@usuarioId IS NULL OR usuario_id = @usuarioId)

    ORDER BY
        fecha_registro DESC,
        id DESC
`);


const historialDetalleStmt = db.prepare(`
    SELECT
        id,
        concepto,
        porcentaje,
        facturacion_base,
        importe

    FROM liquidaciones_sueldo_detalles

    WHERE liquidacion_id = ?

    ORDER BY id
`);


const historialCategoriasStmt = db.prepare(`
    SELECT
        categoria_id,
        categoria_nombre

    FROM liquidaciones_sueldo_detalle_categorias

    WHERE detalle_id = ?

    ORDER BY id
`);


// ------------------------------------------
// FUNCIONES
// ------------------------------------------

export function listarCategoriasSueldos() {

    return categoriasDisponiblesStmt.all();

}





export function obtenerDatosLiquidacion({
    usuarioId,
    desde,
    hasta
}) {

    const usuario = usuarioStmt.get(usuarioId);

    if (!usuario) {
        throw new Error("No se encontró el usuario seleccionado.");
    }

    const parametros = {
        usuarioId,
        desde,
        hasta
    };

    const facturacion =
        facturacionTotalStmt.get(parametros);

    const actividad =
        actividadStmt.get(parametros);

    const categoriasConVentas =
        categoriasFacturacionStmt.all(parametros);

    const categoriasActivas =
        categoriasDisponiblesStmt.all();

    const facturacionPorCategoria = new Map(
        categoriasConVentas.map(item => [
            Number(item.categoria_id),
            Number(item.facturacion) || 0
        ])
    );

    const categorias = categoriasActivas.map(categoria => ({
        categoriaId: Number(categoria.id),
        categoria: categoria.nombre,
        facturacion:
            facturacionPorCategoria.get(Number(categoria.id)) || 0
    }));

    return {
        usuario: {
            id: usuario.id,
            nombre: usuario.nombre
        },

        periodo: {
            desde,
            hasta
        },

        diasActividad:
            Number(actividad?.dias_actividad) || 0,

        facturacionTotal:
            Number(facturacion?.facturacion) || 0,

        categorias
    };

}





// ------------------------------------------
// REGISTRAR LIQUIDACIÓN
// ------------------------------------------

const guardarLiquidacionTransaction = db.transaction(
    ({
        usuarioId,
        desde,
        hasta,
        conceptos,
        observaciones = null
    }) => {

        const datos = obtenerDatosLiquidacion({
            usuarioId,
            desde,
            hasta
        });

        if (!Array.isArray(conceptos) || conceptos.length === 0) {
            throw new Error(
                "Agregá al menos un concepto de liquidación."
            );
        }

        const categoriasMap = new Map(
            datos.categorias.map(item => [
                item.categoriaId,
                item
            ])
        );

        const conceptosCalculados = conceptos.map(concepto => {

            const nombre = String(
                concepto.concepto || ""
            ).trim();

            const porcentaje = Number(concepto.porcentaje);

            if (!nombre) {
                throw new Error(
                    "Todos los conceptos deben tener un nombre."
                );
            }

            if (
                !Number.isFinite(porcentaje) ||
                porcentaje < 0 ||
                porcentaje > 100
            ) {
                throw new Error(
                    `El porcentaje del concepto "${nombre}" debe estar entre 0 y 100.`
                );
            }

            const categoriasIds = [
                ...new Set(
                    (concepto.categorias || [])
                        .map(Number)
                )
            ];

            if (
                categoriasIds.length === 0 ||
                categoriasIds.some(id =>
                    !Number.isInteger(id) || id <= 0
                )
            ) {
                throw new Error(
                    `Seleccioná al menos una categoría para "${nombre}".`
                );
            }

            const categoriasSeleccionadas =
                categoriasIds.map(id => {

                    const categoria = categoriasMap.get(id);

                    if (!categoria) {
                        throw new Error(
                            "Una de las categorías seleccionadas no tiene facturación en el período."
                        );
                    }

                    return categoria;
                });

            const facturacionBase =
                categoriasSeleccionadas.reduce(
                    (total, categoria) =>
                        total + categoria.facturacion,
                    0
                );

            const importe =
                Math.round(
                    facturacionBase * porcentaje
                ) / 100;

            return {
                concepto: nombre,
                porcentaje,
                categorias: categoriasSeleccionadas,
                facturacionBase,
                importe
            };

        });

        const totalLiquidacion =
            conceptosCalculados.reduce(
                (total, concepto) =>
                    total + concepto.importe,
                0
            );

        const resultado = crearLiquidacionStmt.run({

            usuarioId: datos.usuario.id,

            usuarioNombre: datos.usuario.nombre,

            desde,
            hasta,

            diasActividad: datos.diasActividad,

            facturacionTotal: datos.facturacionTotal,

            totalLiquidacion:
                Math.round(totalLiquidacion * 100) / 100,

            observaciones:
                observaciones
                    ? String(observaciones).trim()
                    : null

        });

        const liquidacionId =
            Number(resultado.lastInsertRowid);

        for (const concepto of conceptosCalculados) {

            const detalle = crearDetalleStmt.run({

                liquidacionId,

                concepto: concepto.concepto,

                porcentaje: concepto.porcentaje,

                facturacionBase:
                    concepto.facturacionBase,

                importe:
                    concepto.importe

            });

            const detalleId =
                Number(detalle.lastInsertRowid);

            for (const categoria of concepto.categorias) {

                crearCategoriaDetalleStmt.run({

                    detalleId,

                    categoriaId: categoria.categoriaId,

                    categoriaNombre: categoria.categoria

                });

            }

        }

        return {
            id: liquidacionId,
            usuario: datos.usuario.nombre,
            desde,
            hasta,
            diasActividad: datos.diasActividad,
            facturacionTotal: datos.facturacionTotal,
            conceptos: conceptosCalculados,
            totalLiquidacion:
                Math.round(totalLiquidacion * 100) / 100
        };

    }
);


export function registrarLiquidacion(datos) {

    return guardarLiquidacionTransaction(datos);

}


// ------------------------------------------
// CONSULTAR HISTORIAL
// ------------------------------------------

export function listarLiquidaciones({
    usuarioId = null
} = {}) {

    const registros = historialStmt.all({
        usuarioId
    });

    return registros.map(liquidacion => {

        const detalles =
            historialDetalleStmt.all(liquidacion.id);

        return {
            ...liquidacion,

            detalles: detalles.map(detalle => ({
                ...detalle,

                categorias:
                    historialCategoriasStmt.all(detalle.id)

            }))

        };

    });

}
