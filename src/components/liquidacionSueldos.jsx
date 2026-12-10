
import {
    useEffect,
    useMemo,
    useState
} from "react";

const moneda = new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS"
});

const porcentaje = new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
});

function nuevoConcepto() {
    return {
        id: `${Date.now()}-${Math.random()}`,
        concepto: "",
        porcentaje: "0",
        categorias: []
    };
}

function fechaCorta(valor) {
    if (!valor) return "—";
    return String(valor).slice(0, 10);
}

export default function LiquidacionSueldos({
    desde,
    hasta
}) {
    const [usuarios, setUsuarios] = useState([]);
    const [usuarioId, setUsuarioId] = useState("");
    const [datos, setDatos] = useState(null);
    const [conceptos, setConceptos] = useState([
        nuevoConcepto()
    ]);
    const [historial, setHistorial] = useState([]);
    const [observaciones, setObservaciones] = useState("");
    const [cargando, setCargando] = useState(false);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState("");
    const [mensajeExito, setMensajeExito] = useState("");

    // Usuarios disponibles
    useEffect(() => {
        let vigente = true;

        window.electronAPI.reportes.usuarios()
            .then(resultado => {
                if (vigente) {
                    setUsuarios(resultado || []);
                }
            })
            .catch(err => {
                if (vigente) setError(err.message || String(err));
            });

        return () => {
            vigente = false;
        };
    }, []);

    // Previsualización según usuario y rango de Reportes
    useEffect(() => {
        let vigente = true;

        if (!usuarioId || !desde || !hasta) {
            setDatos(null);
            return () => {
                vigente = false;
            };
        }

        setCargando(true);
        setDatos(null);
        setError("");

        window.electronAPI.reportes.sueldosPrevisualizar({
            usuario_id: Number(usuarioId),
            desde,
            hasta
        })
            .then(resultado => {
                if (vigente) setDatos(resultado);
            })
            .catch(err => {
                if (vigente) {
                    setError(err.message || String(err));
                }
            })
            .finally(() => {
                if (vigente) setCargando(false);
            });

        return () => {
            vigente = false;
        };
    }, [usuarioId, desde, hasta]);

    // Historial del usuario seleccionado
    const cargarHistorial = async () => {
        try {
            const resultado =
                await window.electronAPI.reportes.sueldosHistorial(
                    usuarioId
                        ? { usuario_id: Number(usuarioId) }
                        : {}
                );

            setHistorial(resultado || []);
        } catch (err) {
            setError(err.message || String(err));
        }
    };

    useEffect(() => {
        cargarHistorial();
    }, [usuarioId]);

    // Cálculos de previsualización
    const conceptosCalculados = useMemo(() => {
        if (!datos) return [];

        const categorias = new Map(
            datos.categorias.map(item => [
                Number(item.categoriaId),
                item
            ])
        );

        return conceptos.map(concepto => {
            const seleccionadas = concepto.categorias
                .map(id => categorias.get(Number(id)))
                .filter(Boolean);

            const base = seleccionadas.reduce(
                (total, item) =>
                    total + Number(item.facturacion || 0),
                0
            );

            const pct = Number(concepto.porcentaje) || 0;

            return {
                ...concepto,
                categoriasDetalle: seleccionadas,
                facturacionBase: base,
                importe: Math.round(base * pct) / 100
            };
        });
    }, [datos, conceptos]);

    const totalLiquidacion = conceptosCalculados.reduce(
        (total, item) => total + item.importe,
        0
    );

    const actualizarConcepto = (id, cambios) => {
        setConceptos(actuales =>
            actuales.map(item =>
                item.id === id
                    ? { ...item, ...cambios }
                    : item
            )
        );
    };

    const alternarCategoria = (concepto, categoriaId) => {
        const id = Number(categoriaId);
        const yaSeleccionada =
            concepto.categorias.includes(id);

        const categorias = yaSeleccionada
            ? concepto.categorias.filter(item => item !== id)
            : [...concepto.categorias, id];

        actualizarConcepto(concepto.id, { categorias });
    };

    const agregarConcepto = () => {
        setConceptos(actuales => [
            ...actuales,
            nuevoConcepto()
        ]);
    };

    const eliminarConcepto = id => {
        setConceptos(actuales =>
            actuales.filter(item => item.id !== id)
        );
    };

    const guardar = async () => {
        if (!usuarioId || !datos) return;

        if (conceptos.some(item =>
            !item.concepto.trim() ||
            item.categorias.length === 0
        )) {
            setError(
                "Completá el nombre y las categorías de cada concepto."
            );
            setMensajeExito("");
            return;
        }

        const porcentajesInvalidos = conceptos.some(item => {
            const valor = Number(item.porcentaje);
            return !Number.isFinite(valor) || valor < 0 || valor > 100;
        });

        if (porcentajesInvalidos) {
            setError("Los porcentajes deben estar entre 0 y 100.");
            return;
        }

        const confirmar =
            await window.electronAPI.dialogos.confirmar(
                `¿Registrar la liquidación de ${datos.usuario.nombre} por ${moneda.format(totalLiquidacion)}?`
            );

        if (!confirmar) return;

        setGuardando(true);
        setError("");

        try {
            await window.electronAPI.reportes.sueldosRegistrar({
                usuario_id: Number(usuarioId),
                desde,
                hasta,
                conceptos: conceptos.map(item => ({
                    concepto: item.concepto,
                    porcentaje: Number(item.porcentaje),
                    categorias: item.categorias
                })),
                observaciones
            });

            await cargarHistorial();

            setConceptos([nuevoConcepto()]);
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

    return (
        <details className="report-panel report-user-panel salary-panel">
            <summary>
                <span>
                    <strong>Liquidación de sueldos</strong>
                    <small>
                        Asignación por categorías y porcentajes · Historial de pagos
                    </small>
                </span>
            </summary>

            <div className="report-user-content">
                {error && (
                    <p className="salary-error">{error}</p>
                )}
                {mensajeExito && (
                    <p className="salary-success">{mensajeExito}</p>
                )}

                <div className="form-field report-user-select">
                    <label htmlFor="liquidacion-usuario">
                        Seleccionar usuario
                    </label>

                    <select
                        id="liquidacion-usuario"
                        value={usuarioId}
                        onChange={event => {
                            setUsuarioId(event.target.value);
                            setConceptos([nuevoConcepto()]);
                            setObservaciones("");
                        }}
                    >
                        <option value="">Seleccionar usuario...</option>

                        {usuarios.map(usuario => (
                            <option
                                key={usuario.id}
                                value={usuario.id}
                            >
                                {usuario.nombre}
                                {!usuario.activo ? " (inactivo)" : ""}
                            </option>
                        ))}
                    </select>
                </div>

                {!usuarioId && (
                    <p>Seleccioná un usuario para preparar su liquidación.</p>
                )}

                {cargando && <p>Calculando liquidación...</p>}

                {datos && (
                    <>
                        <section className="report-panel">
                            <h3>Resumen del período</h3>

                            <div className="reports-summary">
                                <article className="report-stat">
                                    <span>Días con actividad</span>
                                    <strong>{datos.diasActividad}</strong>
                                    <small>No representa un control horario.</small>
                                </article>

                                <article className="report-stat">
                                    <span>Facturación atribuida</span>
                                    <strong>
                                        {moneda.format(datos.facturacionTotal)}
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

                        <section className="report-panel">
                            <div className="report-panel-header">
                                <div>
                                    <h3>Conceptos de liquidación</h3>
                                    <p>
                                        Cada concepto calcula su porcentaje
                                        sobre la facturación de las categorías elegidas.
                                    </p>
                                </div>

                                <button
                                    type="button"
                                    onClick={agregarConcepto}
                                >
                                    + Agregar concepto
                                </button>
                            </div>

                            {conceptosCalculados.map((concepto, indice) => (
                                <article
                                    className="salary-concept"
                                    key={concepto.id}
                                >
                                    <div className="salary-concept-header">
                                        <h4>Concepto {indice + 1}</h4>

                                        {conceptos.length > 1 && (
                                            <button
                                                type="button"
                                                className="salary-remove"
                                                onClick={() =>
                                                    eliminarConcepto(concepto.id)
                                                }
                                            >
                                                Eliminar
                                            </button>
                                        )}
                                    </div>

                                    <div className="salary-fields">
                                        <div className="form-field">
                                            <label>Nombre del concepto</label>
                                            <input
                                                type="text"
                                                placeholder="Ej. Comisión de ventas"
                                                value={concepto.concepto}
                                                onChange={event =>
                                                    actualizarConcepto(
                                                        concepto.id,
                                                        { concepto: event.target.value }
                                                    )
                                                }
                                            />
                                        </div>

                                        <div className="form-field">
                                            <label>Porcentaje (%)</label>
                                            <input
                                                type="number"
                                                min="0"
                                                max="100"
                                                step="0.01"
                                                value={concepto.porcentaje}
                                                onChange={event =>
                                                    actualizarConcepto(
                                                        concepto.id,
                                                        { porcentaje: event.target.value }
                                                    )
                                                }
                                            />
                                        </div>
                                    </div>

                                    <div className="salary-categories">
                                        <strong>Categorías incluidas</strong>

                                        <div className="salary-category-list">
                                            {datos.categorias.map(categoria => (
                                                <label
                                                    className="salary-category"
                                                    key={categoria.categoriaId}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        checked={concepto.categorias.includes(
                                                            Number(categoria.categoriaId)
                                                        )}
                                                        onChange={() =>
                                                            alternarCategoria(
                                                                concepto,
                                                                categoria.categoriaId
                                                            )
                                                        }
                                                    />

                                                    <span>{categoria.categoria}</span>

                                                    <small>
                                                        {moneda.format(categoria.facturacion)}
                                                    </small>
                                                </label>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="salary-calculation">
                                        <span>
                                            Base: {moneda.format(concepto.facturacionBase)}
                                        </span>
                                        <span>
                                            {porcentaje.format(
                                                Number(concepto.porcentaje) || 0
                                            )}%
                                        </span>
                                        <strong>
                                            {moneda.format(concepto.importe)}
                                        </strong>
                                    </div>
                                </article>
                            ))}
                        </section>

                        <section className="salary-total">
                            <span>Total de la liquidación</span>
                            <strong>{moneda.format(totalLiquidacion)}</strong>
                        </section>

                        <div className="form-field salary-observations">
                            <label>Observaciones (opcional)</label>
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
                            disabled={guardando || !conceptos.length}
                        >
                            {guardando
                                ? "Registrando..."
                                : "Registrar liquidación"}
                        </button>
                    </>
                )}

                <section className="report-panel salary-history">
                    <h3>Historial de liquidaciones</h3>

                    {!historial.length ? (
                        <p>Todavía no hay liquidaciones registradas.</p>
                    ) : (
                        <div className="report-table-wrapper">
                            <table className="report-table">
                                <thead>
                                    <tr>
                                        <th>Fecha de registro</th>
                                        <th>Usuario</th>
                                        <th>Período</th>
                                        <th>Días</th>
                                        <th>Total</th>
                                        <th>Detalle</th>
                                    </tr>
                                </thead>

                                <tbody>
                                    {historial.map(item => (
                                        <tr key={item.id}>
                                            <td>{fechaCorta(item.fecha_registro)}</td>
                                            <td>{item.usuario_nombre}</td>
                                            <td>
                                                {fechaCorta(item.desde)} al{" "}
                                                {fechaCorta(item.hasta)}
                                            </td>
                                            <td>{item.dias_actividad}</td>
                                            <td>
                                                <strong>
                                                    {moneda.format(item.total_liquidacion)}
                                                </strong>
                                            </td>
                                            <td>
                                                <details>
                                                    <summary>Ver</summary>
                                                    {item.detalles?.map(detalle => (
                                                        <div
                                                            className="salary-history-detail"
                                                            key={detalle.id}
                                                        >
                                                            <strong>{detalle.concepto}</strong>
                                                            <span>
                                                                {porcentaje.format(detalle.porcentaje)}%
                                                            </span>
                                                            <span>
                                                                Base: {moneda.format(detalle.facturacion_base)}
                                                            </span>
                                                            <strong>
                                                                {moneda.format(detalle.importe)}
                                                            </strong>
                                                            <small>
                                                                Categorías:{" "}
                                                                {detalle.categorias
                                                                    .map(cat => cat.categoria_nombre)
                                                                    .join(", ")}
                                                            </small>
                                                        </div>
                                                    ))}
                                                    {item.observaciones && (
                                                        <p>{item.observaciones}</p>
                                                    )}
                                                </details>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            </div>
        </details>
    );
}
