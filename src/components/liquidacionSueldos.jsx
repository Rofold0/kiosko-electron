
import {
    useEffect,
    useMemo,
    useState
} from "react";


const moneda = new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS"
});

const porcentajeFormato = new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
});


function fechaCorta(valor) {
    if (!valor) return "—";
    return String(valor).slice(0, 10);
}


function porcentajeNumero(valor) {
    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : 0;
}


function nuevoIdCategoria(categoriaId) {
    return String(categoriaId);
}


export default function LiquidacionSueldos({
    desde,
    hasta
}) {

    const [usuarios, setUsuarios] = useState([]);

    const [usuariosSeleccionados, setUsuariosSeleccionados] =
        useState([]);

    const [datos, setDatos] = useState(null);

    const [porcentajes, setPorcentajes] = useState({});

    const [historial, setHistorial] = useState([]);

    const [observaciones, setObservaciones] = useState("");

    const [cargandoUsuarios, setCargandoUsuarios] = useState(true);
    const [cargando, setCargando] = useState(false);
    const [guardando, setGuardando] = useState(false);

    const [error, setError] = useState("");
    const [mensajeExito, setMensajeExito] = useState("");


    const idsSeleccionados = useMemo(
        () => usuariosSeleccionados
            .map(Number)
            .filter(id => Number.isInteger(id) && id > 0),
        [usuariosSeleccionados]
    );

    const claveSeleccionados = idsSeleccionados.join(",");


    // ==================================================
    // USUARIOS
    // ==================================================

    useEffect(() => {

        let vigente = true;

        setCargandoUsuarios(true);

        window.electronAPI.reportes.usuarios()
            .then(resultado => {

                if (vigente) {
                    setUsuarios(resultado || []);
                }

            })
            .catch(err => {

                if (vigente) {
                    setError(err.message || String(err));
                }

            })
            .finally(() => {

                if (vigente) {
                    setCargandoUsuarios(false);
                }

            });

        return () => {
            vigente = false;
        };

    }, []);


    // ==================================================
    // PREVISUALIZACIÓN
    // ==================================================

    useEffect(() => {

        let vigente = true;

        if (
            idsSeleccionados.length === 0 ||
            !desde ||
            !hasta
        ) {
            setDatos(null);
            setCargando(false);

            return () => {
                vigente = false;
            };
        }

        setCargando(true);
        setDatos(null);
        setError("");
        setMensajeExito("");

        window.electronAPI.reportes.sueldosPrevisualizar({

            usuarios_ids: idsSeleccionados,

            desde,
            hasta

        })
            .then(resultado => {

                if (vigente) {
                    setDatos(resultado);
                }

            })
            .catch(err => {

                if (vigente) {
                    setError(err.message || String(err));
                }

            })
            .finally(() => {

                if (vigente) {
                    setCargando(false);
                }

            });

        return () => {
            vigente = false;
        };

    }, [claveSeleccionados, desde, hasta]);


    // ==================================================
    // HISTORIAL
    // ==================================================

    const cargarHistorial = async () => {

        try {

            const resultado =
                await window.electronAPI.reportes.sueldosHistorial();

            setHistorial(resultado || []);

        } catch (err) {

            setError(err.message || String(err));

        }

    };


    useEffect(() => {
        cargarHistorial();
    }, []);


    // ==================================================
    // SELECCIÓN DE EMPLEADOS
    // ==================================================

    const alternarUsuario = usuarioId => {

        const id = String(usuarioId);

        setUsuariosSeleccionados(actuales => {

            const yaSeleccionado = actuales.includes(id);

            return yaSeleccionado
                ? actuales.filter(item => item !== id)
                : [...actuales, id];

        });

        setPorcentajes({});
        setObservaciones("");
        setMensajeExito("");

    };


    const empleadosDatos = datos?.empleados || [];
    const categorias = datos?.categorias || [];


    // ==================================================
    // PORCENTAJES
    // ==================================================

    const cambiarPorcentaje = (
        usuarioId,
        categoriaId,
        valor
    ) => {

        setPorcentajes(actuales => ({

            ...actuales,

            [usuarioId]: {

                ...(actuales[usuarioId] || {}),

                [nuevoIdCategoria(categoriaId)]: valor

            }

        }));

    };


    const obtenerPorcentaje = (
        usuarioId,
        categoriaId
    ) => {

        return porcentajes[usuarioId]?.[
            nuevoIdCategoria(categoriaId)
        ] ?? "";

    };


    // ==================================================
    // CÁLCULOS
    // ==================================================

    const calculo = useMemo(() => {

        if (!datos) {
            return {
                empleados: [],
                categorias: [],
                total: 0,
                valido: false,
                errores: []
            };
        }


        const errores = [];

        const categoriasCalculadas = categorias.map(categoria => {

            const asignaciones = empleadosDatos.map(empleado => {

                const valor = obtenerPorcentaje(
                    empleado.usuarioId,
                    categoria.categoriaId
                );

                const pct = porcentajeNumero(valor);
                if (pct < 0 || pct > 100) {
    errores.push(
        `El porcentaje de ${empleado.usuarioNombre} en "${categoria.categoria}" debe estar entre 0 y 100.`
    );
}

                const base = Math.max(
                    0,
                    Number(categoria.margenBruto || 0)
                );

                return {
                    usuarioId: empleado.usuarioId,
                    usuarioNombre: empleado.usuarioNombre,
                    porcentaje: pct,
                    importe: Math.round(
                        (base * pct / 100 + Number.EPSILON) * 100
                    ) / 100
                };

            });


            const porcentajeAsignado = asignaciones.reduce(
                (total, item) => total + item.porcentaje,
                0
            );


            if (porcentajeAsignado > 100.000001) {
                errores.push(
                    `La categoría "${categoria.categoria}" supera el 100%.`
                );
            }


            return {
                ...categoria,
                asignaciones,
                porcentajeAsignado,
                porcentajeRestante: Math.max(
                    0,
                    100 - porcentajeAsignado
                )
            };

        });


        const empleadosCalculados = empleadosDatos.map(empleado => {

            const detalles = categoriasCalculadas.map(categoria => {

                const asignacion = categoria.asignaciones.find(
                    item => item.usuarioId === empleado.usuarioId
                );

                return {
                    categoriaId: categoria.categoriaId,
                    categoria: categoria.categoria,
                    margenBruto: categoria.margenBruto,
                    porcentaje: asignacion?.porcentaje || 0,
                    importe: asignacion?.importe || 0
                };

            });


            const total = detalles.reduce(
                (suma, detalle) => suma + detalle.importe,
                0
            );


            return {
                ...empleado,
                detalles,
                total
            };

        });


        const total = empleadosCalculados.reduce(
            (suma, empleado) => suma + empleado.total,
            0
        );


        const hayAsignacion = categoriasCalculadas.some(
            categoria => categoria.porcentajeAsignado > 0
        );


        if (!hayAsignacion) {
            errores.push(
                "Asigná al menos un porcentaje para calcular la liquidación."
            );
        }


        return {
            empleados: empleadosCalculados,
            categorias: categoriasCalculadas,
            total,
            valido: errores.length === 0,
            errores
        };

    }, [datos, porcentajes]);


    // ==================================================
    // REGISTRAR
    // ==================================================

    const guardar = async () => {

        if (!datos || !calculo.valido || guardando) {
            return;
        }


        const empleadosParaGuardar = calculo.empleados.map(empleado => ({

            usuario_id: empleado.usuarioId,

            porcentajes: empleado.detalles
                .filter(detalle => detalle.porcentaje > 0)
                .map(detalle => ({
                    categoria_id: detalle.categoriaId,
                    porcentaje: detalle.porcentaje
                }))

        }));


        const detalleConfirmacion = calculo.empleados
            .map(empleado =>
                `${empleado.usuarioNombre}: ${moneda.format(empleado.total)}`
            )
            .join("\n");


        const confirmar =
            await window.electronAPI.dialogos.confirmar(
                `¿Registrar la liquidación del ${desde} al ${hasta}?\n\n${detalleConfirmacion}\n\nTOTAL: ${moneda.format(calculo.total)}`
            );


        if (!confirmar) return;


        setGuardando(true);
        setError("");
        setMensajeExito("");


        try {

            await window.electronAPI.reportes.sueldosRegistrar({

                desde,
                hasta,

                empleados: empleadosParaGuardar,

                observaciones

            });


            await cargarHistorial();

            setPorcentajes({});
            setObservaciones("");

            setMensajeExito(
                "La liquidación se registró correctamente."
            );

        } catch (err) {

            setError(err.message || String(err));

        } finally {

            setGuardando(false);

        }

    };


    // ==================================================
    // RENDER
    // ==================================================

    return (

        <details className="report-panel report-user-panel salary-panel">

            <summary>
                <span>
                    <strong>Liquidación de sueldos</strong>

                    <small>
                        Liquidación por período · Varios empleados · Margen bruto por categoría
                    </small>
                </span>
            </summary>


            <div className="report-user-content">

                {error && (
                    <p className="salary-error">
                        {error}
                    </p>
                )}

                {mensajeExito && (
                    <p className="salary-success">
                        {mensajeExito}
                    </p>
                )}


                {/* ======================================
                    SELECCIÓN DE EMPLEADOS
                ====================================== */}

                <section className="report-panel">

                    <h3>Empleados incluidos</h3>

                    <p>
                        Seleccioná todos los empleados cuyas ventas
                        deben formar parte de esta liquidación.
                    </p>


                    {cargandoUsuarios ? (

                        <p>Cargando empleados...</p>

                    ) : (

                        <div className="salary-category-list">

                            {usuarios.map(usuario => (

                                <label
                                    className="salary-category"
                                    key={usuario.id}
                                >

                                    <input
                                        type="checkbox"

                                        checked={usuariosSeleccionados.includes(
                                            String(usuario.id)
                                        )}

                                        onChange={() =>
                                            alternarUsuario(usuario.id)
                                        }
                                    />

                                    <span>
                                        {usuario.nombre}
                                        {!usuario.activo ? " (inactivo)" : ""}
                                    </span>

                                </label>

                            ))}

                        </div>

                    )}

                </section>


                {!usuariosSeleccionados.length && (

                    <p>
                        Seleccioná uno o más empleados para preparar
                        la liquidación.
                    </p>

                )}


                {cargando && (
                    <p>Calculando ventas y márgenes...</p>
                )}


                {datos && (

                    <>

                        {/* ==================================
                            RESUMEN GLOBAL
                        ================================== */}

                        <section className="report-panel">

                            <h3>Resumen del período</h3>

                            <p>
                                Ventas realizadas exclusivamente por
                                los empleados seleccionados.
                            </p>


                            <div className="reports-summary">

                                <article className="report-stat">

                                    <span>Facturación</span>

                                    <strong>
                                        {moneda.format(
                                            datos.resumen.facturacionTotal
                                        )}
                                    </strong>

                                </article>


                                <article className="report-stat">

                                    <span>Costo de ventas</span>

                                    <strong>
                                        {moneda.format(
                                            datos.resumen.costoTotal
                                        )}
                                    </strong>

                                </article>


                                <article className="report-stat">

                                    <span>Margen bruto</span>

                                    <strong>
                                        {moneda.format(
                                            datos.resumen.margenBrutoTotal
                                        )}
                                    </strong>

                                </article>


                                <article className="report-stat">

                                    <span>Período</span>

                                    <strong>
                                        {desde} al {hasta}
                                    </strong>

                                </article>

                            </div>

                        </section>


                        {/* ==================================
                            ACTIVIDAD INDIVIDUAL
                        ================================== */}

                        <section className="report-panel">

                            <h3>Actividad de empleados</h3>

                            <div className="report-table-wrapper">

                                <table className="report-table">

                                    <thead>
                                        <tr>
                                            <th>Empleado</th>
                                            <th>Días con actividad</th>
                                            <th>Facturación</th>
                                            <th>Margen bruto</th>
                                        </tr>
                                    </thead>

                                    <tbody>

                                        {empleadosDatos.map(empleado => (

                                            <tr key={empleado.usuarioId}>

                                                <td>
                                                    {empleado.usuarioNombre}
                                                </td>

                                                <td>
                                                    {empleado.diasActividad}
                                                </td>

                                                <td>
                                                    {moneda.format(
                                                        empleado.facturacionTotal
                                                    )}
                                                </td>

                                                <td>
                                                    {moneda.format(
                                                        empleado.margenBrutoTotal
                                                    )}
                                                </td>

                                            </tr>

                                        ))}

                                    </tbody>

                                </table>

                            </div>

                            <small>
                                Los días se cuentan según la actividad
                                registrada, no representan un control horario.
                            </small>

                        </section>


                        {/* ==================================
                            ASIGNACIÓN POR CATEGORÍA
                        ================================== */}

                        <section className="report-panel">

                            <div className="report-panel-header">

                                <div>

                                    <h3>Asignación por categoría</h3>

                                    <p>
                                        El porcentaje de cada empleado se
                                        calcula sobre el margen bruto de la
                                        categoría generado por todo el grupo.
                                    </p>

                                </div>

                            </div>


                            {calculo.errores.map((mensaje, indice) => (

                                <p
                                    className="salary-error"
                                    key={indice}
                                >
                                    {mensaje}
                                </p>

                            ))}


                            <div className="report-table-wrapper">

                                <table className="report-table">

                                    <thead>

                                        <tr>
                                            <th>Categoría</th>
                                            <th>Facturación</th>
                                            <th>Costo</th>
                                            <th>Margen bruto</th>

                                            {empleadosDatos.map(empleado => (
                                                <th key={empleado.usuarioId}>
                                                    {empleado.usuarioNombre}
                                                </th>
                                            ))}

                                            <th>Asignado</th>
                                            <th>Disponible</th>
                                        </tr>

                                    </thead>


                                    <tbody>

                                        {calculo.categorias.map(categoria => (

                                            <tr key={categoria.categoriaId}>

                                                <td>
                                                    <strong>
                                                        {categoria.categoria}
                                                    </strong>
                                                </td>


                                                <td>
                                                    {moneda.format(
                                                        categoria.facturacion
                                                    )}
                                                </td>


                                                <td>
                                                    {moneda.format(
                                                        categoria.costoTotal
                                                    )}
                                                </td>


                                                <td>
                                                    <strong>
                                                        {moneda.format(
                                                            categoria.margenBruto
                                                        )}
                                                    </strong>

                                                    {categoria.margenBruto < 0 && (
                                                        <small>
                                                            Base salarial: $0
                                                        </small>
                                                    )}
                                                </td>


                                                {empleadosDatos.map(empleado => (

                                                    <td key={empleado.usuarioId}>

                                                        <input
                                                            type="number"
                                                            min="0"
                                                            max="100"
                                                            step="0.01"
                                                            className="salary-percentage-input"

                                                            value={obtenerPorcentaje(
                                                                empleado.usuarioId,
                                                                categoria.categoriaId
                                                            )}

                                                            onChange={event =>
                                                                cambiarPorcentaje(
                                                                    empleado.usuarioId,
                                                                    categoria.categoriaId,
                                                                    event.target.value
                                                                )
                                                            }

                                                            aria-label={
                                                                `Porcentaje de ${empleado.usuarioNombre} en ${categoria.categoria}`
                                                            }
                                                        />

                                                        <small>
                                                            {moneda.format(
                                                                categoria.asignaciones.find(
                                                                    item => item.usuarioId === empleado.usuarioId
                                                                )?.importe || 0
                                                            )}
                                                        </small>

                                                    </td>

                                                ))}


                                                <td>
                                                    <strong>
                                                        {porcentajeFormato.format(
                                                            categoria.porcentajeAsignado
                                                        )}%
                                                    </strong>
                                                </td>


                                                <td>
                                                    <span
                                                        className={
                                                            categoria.porcentajeAsignado > 100
                                                                ? "salary-error"
                                                                : ""
                                                        }
                                                    >
                                                        {porcentajeFormato.format(
                                                            categoria.porcentajeRestante
                                                        )}%
                                                    </span>
                                                </td>

                                            </tr>

                                        ))}

                                    </tbody>

                                </table>

                            </div>

                            <small>
                                La suma de porcentajes por categoría
                                no puede superar el 100%.
                            </small>

                        </section>


                        {/* ==================================
                            TOTALES INDIVIDUALES
                        ================================== */}

                        <section className="report-panel">

                            <h3>Liquidación por empleado</h3>

                            <div className="report-table-wrapper">

                                <table className="report-table">

                                    <thead>
                                        <tr>
                                            <th>Empleado</th>
                                            <th>Días</th>
                                            <th>Facturación</th>
                                            <th>Margen bruto</th>
                                            <th>Total a liquidar</th>
                                        </tr>
                                    </thead>

                                    <tbody>

                                        {calculo.empleados.map(empleado => (

                                            <tr key={empleado.usuarioId}>

                                                <td>
                                                    <strong>
                                                        {empleado.usuarioNombre}
                                                    </strong>
                                                </td>

                                                <td>
                                                    {empleado.diasActividad}
                                                </td>

                                                <td>
                                                    {moneda.format(
                                                        empleado.facturacionTotal
                                                    )}
                                                </td>

                                                <td>
                                                    {moneda.format(
                                                        empleado.margenBrutoTotal
                                                    )}
                                                </td>

                                                <td>
                                                    <strong>
                                                        {moneda.format(
                                                            empleado.total
                                                        )}
                                                    </strong>
                                                </td>

                                            </tr>

                                        ))}

                                    </tbody>

                                </table>

                            </div>

                        </section>


                        <section className="salary-total">

                            <span>
                                Total de la liquidación
                            </span>

                            <strong>
                                {moneda.format(calculo.total)}
                            </strong>

                        </section>


                        <div className="form-field salary-observations">

                            <label>
                                Observaciones (opcional)
                            </label>

                            <textarea
                                rows="3"
                                value={observaciones}
                                onChange={event =>
                                    setObservaciones(event.target.value)
                                }
                                placeholder="Notas sobre esta liquidación..."
                            />

                        </div>


                        <button
                            type="button"
                            onClick={guardar}
                            disabled={
                                guardando ||
                                !calculo.valido
                            }
                        >
                            {guardando
                                ? "Registrando..."
                                : "Registrar liquidación"}
                        </button>

                    </>

                )}


                {/* ======================================
                    HISTORIAL
                ====================================== */}

                <section className="report-panel salary-history">

                    <h3>Historial de liquidaciones</h3>


                    {!historial.length ? (

                        <p>
                            Todavía no hay liquidaciones registradas.
                        </p>

                    ) : (

                        <div className="report-table-wrapper">

                            <table className="report-table">

                                <thead>

                                    <tr>
                                        <th>Registro</th>
                                        <th>Período</th>
                                        <th>Empleados</th>
                                        <th>Facturación</th>
                                        <th>Margen bruto</th>
                                        <th>Total liquidado</th>
                                        <th>Detalle</th>
                                    </tr>

                                </thead>


                                <tbody>

                                    {historial.map(item => {

                                        const esPeriodo =
                                            item.tipo === "PERIODO";

                                        const empleados = esPeriodo
                                            ? item.empleados || []
                                            : [{
                                                id: item.id,
                                                usuario_nombre: item.usuario_nombre,
                                                dias_actividad: item.dias_actividad,
                                                total_liquidacion: item.total_liquidacion,
                                                detalles: item.detalles || []
                                            }];


                                        return (

                                            <tr key={`${item.tipo}-${item.id}`}>

                                                <td>
                                                    {fechaCorta(item.fecha_registro)}
                                                </td>

                                                <td>
                                                    {fechaCorta(item.desde)} al{" "}
                                                    {fechaCorta(item.hasta)}
                                                </td>

                                                <td>
                                                    {empleados.map(empleado =>
                                                        empleado.usuario_nombre
                                                    ).join(", ")}
                                                </td>

                                                <td>
                                                    {moneda.format(
                                                        item.facturacion_total || 0
                                                    )}
                                                </td>

                                                <td>
                                                    {moneda.format(
                                                        item.margen_bruto_total || 0
                                                    )}
                                                </td>

                                                <td>
                                                    <strong>
                                                        {moneda.format(
                                                            esPeriodo
                                                                ? item.totalLiquidacion
                                                                : item.total_liquidacion
                                                        )}
                                                    </strong>
                                                </td>

                                                <td>

                                                    <details>

                                                        <summary>
                                                            Ver
                                                        </summary>


                                                        {esPeriodo && item.categorias?.length > 0 && (

                                                            <div className="salary-history-detail">

                                                                <strong>
                                                                    Resumen por categoría
                                                                </strong>

                                                                {item.categorias.map((categoria, indice) => (

                                                                    <div key={indice}>

                                                                        <span>
                                                                            {categoria.categoria_nombre}
                                                                        </span>

                                                                        <small>
                                                                            Facturación: {moneda.format(categoria.facturacion)}
                                                                        </small>

                                                                        <small>
                                                                            Costo: {moneda.format(categoria.costo_total)}
                                                                        </small>

                                                                        <small>
                                                                            Margen: {moneda.format(categoria.margen_bruto)}
                                                                        </small>

                                                                    </div>

                                                                ))}

                                                            </div>

                                                        )}


                                                        {empleados.map(empleado => (

                                                            <div
                                                                className="salary-history-detail"
                                                                key={empleado.id}
                                                            >

                                                                <strong>
                                                                    {empleado.usuario_nombre}
                                                                </strong>

                                                                <span>
                                                                    Días: {empleado.dias_actividad}
                                                                </span>

                                                                <strong>
                                                                    {moneda.format(
                                                                        empleado.total_liquidacion
                                                                    )}
                                                                </strong>


                                                                {empleado.detalles?.map(detalle => (

                                                                    <div key={detalle.id}>

                                                                        <span>
                                                                            {detalle.categoria_nombre || detalle.concepto}
                                                                        </span>

                                                                        <span>
                                                                            {porcentajeFormato.format(
                                                                                detalle.porcentaje
                                                                            )}%
                                                                        </span>

                                                                        <small>
                                                                            Margen base: {moneda.format(
                                                                                detalle.margen_bruto_base ??
                                                                                detalle.facturacion_base
                                                                            )}
                                                                        </small>

                                                                        <strong>
                                                                            {moneda.format(detalle.importe)}
                                                                        </strong>

                                                                    </div>

                                                                ))}

                                                            </div>

                                                        ))}


                                                        {item.observaciones && (
                                                            <p>
                                                                {item.observaciones}
                                                            </p>
                                                        )}

                                                    </details>

                                                </td>

                                            </tr>

                                        );

                                    })}

                                </tbody>

                            </table>

                        </div>

                    )}

                </section>

            </div>

        </details>

    );

}
