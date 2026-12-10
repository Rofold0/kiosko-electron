const migrations = [

    {
        version: 1,

        name: "productos-subcategoria-indices",

        up(db) {

            const columnas =
                db.pragma(
                    "table_info(productos)"
                );


            const tieneSubcategoria =
                columnas.some(
                    (columna) =>
                        columna.name ===
                        "subcategoria_id"
                );


            if (!tieneSubcategoria) {

                db.exec(`
                    ALTER TABLE productos
                    ADD COLUMN subcategoria_id INTEGER
                    REFERENCES subcategorias(id);
                `);

            }


            db.exec(`
                CREATE UNIQUE INDEX IF NOT EXISTS
                idx_productos_codigo_activo
                ON productos(
                    LOWER(codigo)
                )
                WHERE
                    activo = 1
                    AND codigo IS NOT NULL
                    AND TRIM(codigo) <> '';


                CREATE INDEX IF NOT EXISTS
                idx_productos_categoria_activo
                ON productos(
                    categoria_id,
                    activo
                );


                CREATE INDEX IF NOT EXISTS
                idx_productos_subcategoria_activo
                ON productos(
                    subcategoria_id,
                    activo
                );


                CREATE INDEX IF NOT EXISTS
                idx_productos_nombre
                ON productos(
                    nombre COLLATE NOCASE
                );
            `);

        }
    },
    {
        version: 2,

        name: "historial-stock",

        up(db) {

            db.exec(`
            CREATE INDEX IF NOT EXISTS
            idx_movimientos_stock_producto_fecha
            ON movimientos_stock(
                producto_id,
                fecha DESC
            );
        `);


            db.exec(`
            INSERT INTO movimientos_stock (
                producto_id,
                tipo,
                cantidad,
                stock_anterior,
                stock_nuevo,
                motivo,
                fecha
            )

            SELECT
                p.id,
                'INICIAL',
                p.stock_actual,
                0,
                p.stock_actual,
                'Stock existente al iniciar historial',
                strftime(
                    '%Y-%m-%dT%H:%M:%fZ',
                    'now'
                )

            FROM productos p

            WHERE
                p.activo = 1
                AND p.stock_actual > 0

                AND NOT EXISTS (
                    SELECT 1
                    FROM movimientos_stock m
                    WHERE m.producto_id = p.id
                );
        `);

        }
    },
    {
        version: 3,

        name: "indices-lista-compras",

        up(db) {

            db.exec(`
            CREATE INDEX IF NOT EXISTS
            idx_lista_compras_estado_fecha
            ON lista_compras(
                estado,
                fecha_creacion DESC
            );


            CREATE INDEX IF NOT EXISTS
            idx_items_lista_compras_lista
            ON items_lista_compras(
                lista_id,
                comprado,
                id
            );


            CREATE INDEX IF NOT EXISTS
            idx_items_lista_compras_producto
            ON items_lista_compras(
                lista_id,
                producto_id
            )
            WHERE producto_id IS NOT NULL;
        `);

        },

    },
    {
        version: 4,

        name: "indices-proveedores",

        up(db) {

            db.exec(`
            CREATE UNIQUE INDEX IF NOT EXISTS
            idx_proveedores_nombre_activo
            ON proveedores(
                LOWER(nombre)
            )
            WHERE activo = 1;


            CREATE UNIQUE INDEX IF NOT EXISTS
            idx_productos_proveedores_unico
            ON productos_proveedores(
                producto_id,
                proveedor_id
            );


            CREATE INDEX IF NOT EXISTS
            idx_productos_proveedores_proveedor
            ON productos_proveedores(
                proveedor_id,
                producto_id
            );
        `);

        }
    },
    {
        version: 5,

        name: "compras-integracion-lista-indices",

        up(db) {

            const columnas =
                db.pragma(
                    "table_info(items_compra)"
                );


            const tieneListaItem =
                columnas.some(
                    (columna) =>
                        columna.name ===
                        "lista_item_id"
                );


            if (!tieneListaItem) {

                db.exec(`
                ALTER TABLE items_compra

                ADD COLUMN lista_item_id
                    INTEGER
                    REFERENCES items_lista_compras(id)
                    ON DELETE SET NULL;
            `);

            }


            db.exec(`
            CREATE INDEX IF NOT EXISTS
            idx_compras_fecha
            ON compras(
                fecha DESC
            );


            CREATE INDEX IF NOT EXISTS
            idx_compras_proveedor_fecha
            ON compras(
                proveedor_id,
                fecha DESC
            );


            CREATE INDEX IF NOT EXISTS
            idx_items_compra_compra
            ON items_compra(
                compra_id
            );


            CREATE INDEX IF NOT EXISTS
            idx_items_compra_producto
            ON items_compra(
                producto_id
            );


            CREATE INDEX IF NOT EXISTS
            idx_items_compra_lista_item
            ON items_compra(
                lista_item_id
            )
            WHERE lista_item_id IS NOT NULL;
        `);

        }
    },
    {
        version: 6,

        name: "reversion-compras",

        up(db) {

            const columnasCompras =
                db.pragma(
                    "table_info(compras)"
                );


            const tieneEstado =
                columnasCompras.some(
                    (columna) =>
                        columna.name === "estado"
                );

            const tieneFechaReversion =
                columnasCompras.some(
                    (columna) =>
                        columna.name ===
                        "fecha_reversion"
                );

            const tieneMotivoReversion =
                columnasCompras.some(
                    (columna) =>
                        columna.name ===
                        "motivo_reversion"
                );


            if (!tieneEstado) {

                db.exec(`
                ALTER TABLE compras
                ADD COLUMN estado TEXT
                NOT NULL
                DEFAULT 'ACTIVA';
            `);

            }


            if (!tieneFechaReversion) {

                db.exec(`
                ALTER TABLE compras
                ADD COLUMN fecha_reversion TEXT;
            `);

            }


            if (!tieneMotivoReversion) {

                db.exec(`
                ALTER TABLE compras
                ADD COLUMN motivo_reversion TEXT;
            `);

            }


            const columnasItems =
                db.pragma(
                    "table_info(items_compra)"
                );


            const agregarColumna =
                (
                    nombre,
                    sql
                ) => {

                    const existe =
                        columnasItems.some(
                            (columna) =>
                                columna.name === nombre
                        );


                    if (!existe) {
                        db.exec(sql);
                    }

                };


            agregarColumna(
                "producto_proveedor_id",
                `
                ALTER TABLE items_compra
                ADD COLUMN producto_proveedor_id
                INTEGER
                REFERENCES productos_proveedores(id);
            `
            );


            agregarColumna(
                "costo_anterior_proveedor",
                `
                ALTER TABLE items_compra
                ADD COLUMN costo_anterior_proveedor REAL;
            `
            );


            agregarColumna(
                "lista_cantidad_anterior",
                `
                ALTER TABLE items_compra
                ADD COLUMN lista_cantidad_anterior INTEGER;
            `
            );


            agregarColumna(
                "lista_comprado_anterior",
                `
                ALTER TABLE items_compra
                ADD COLUMN lista_comprado_anterior INTEGER;
            `
            );


            db.exec(`
            CREATE INDEX IF NOT EXISTS
            idx_compras_estado_fecha
            ON compras(
                estado,
                fecha DESC
            );
        `);

        }
    },
    {
        version: 7,

        name: "precios-vigentes-indices",

        up(db) {

            /*
             * Por seguridad, si hubiese más de
             * un precio vigente viejo para un
             * producto, dejamos sólo el último.
             */

            db.exec(`
            UPDATE precios

            SET fecha_hasta =
                strftime(
                    '%Y-%m-%dT%H:%M:%fZ',
                    'now'
                )

            WHERE
                fecha_hasta IS NULL

                AND id NOT IN (
                    SELECT
                        MAX(id)

                    FROM precios

                    WHERE
                        fecha_hasta IS NULL

                    GROUP BY
                        producto_id
                );
        `);


            db.exec(`
            CREATE UNIQUE INDEX IF NOT EXISTS
            idx_precios_producto_vigente
            ON precios(
                producto_id
            )
            WHERE
                fecha_hasta IS NULL;


            CREATE INDEX IF NOT EXISTS
            idx_precios_producto_fecha
            ON precios(
                producto_id,
                fecha_desde DESC
            );
        `);

        }
    },
    {
        version: 8,

        name: "ventas-reversion-costos-indices",

        up(db) {

            const columnasVentas =
                db.pragma(
                    "table_info(ventas)"
                );


            const agregarVenta =
                (nombre, sql) => {

                    const existe =
                        columnasVentas.some(
                            (columna) =>
                                columna.name === nombre
                        );


                    if (!existe) {
                        db.exec(sql);
                    }

                };


            agregarVenta(
                "estado",
                `
                ALTER TABLE ventas
                ADD COLUMN estado TEXT
                NOT NULL
                DEFAULT 'ACTIVA';
            `
            );


            agregarVenta(
                "fecha_reversion",
                `
                ALTER TABLE ventas
                ADD COLUMN fecha_reversion TEXT;
            `
            );


            agregarVenta(
                "motivo_reversion",
                `
                ALTER TABLE ventas
                ADD COLUMN motivo_reversion TEXT;
            `
            );


            const columnasItems =
                db.pragma(
                    "table_info(items_venta)"
                );


            const agregarItem =
                (nombre, sql) => {

                    const existe =
                        columnasItems.some(
                            (columna) =>
                                columna.name === nombre
                        );


                    if (!existe) {
                        db.exec(sql);
                    }

                };


            agregarItem(
                "precio_id",
                `
                ALTER TABLE items_venta
                ADD COLUMN precio_id INTEGER
                REFERENCES precios(id);
            `
            );


            agregarItem(
                "costo_unitario",
                `
                ALTER TABLE items_venta
                ADD COLUMN costo_unitario REAL
                NOT NULL
                DEFAULT 0;
            `
            );


            db.exec(`
            CREATE INDEX IF NOT EXISTS
            idx_ventas_fecha
            ON ventas(fecha DESC);


            CREATE INDEX IF NOT EXISTS
            idx_ventas_estado_fecha
            ON ventas(
                estado,
                fecha DESC
            );


            CREATE INDEX IF NOT EXISTS
            idx_ventas_metodo_fecha
            ON ventas(
                metodo_pago,
                fecha DESC
            );


            CREATE INDEX IF NOT EXISTS
            idx_items_venta_venta
            ON items_venta(venta_id);


            CREATE INDEX IF NOT EXISTS
            idx_items_venta_producto
            ON items_venta(producto_id);


            CREATE INDEX IF NOT EXISTS
            idx_movimientos_caja_venta
            ON movimientos_caja(venta_id);
        `);

        }
    },
    {
        version: 9,

        name: "sesiones-caja-metodos-movimientos",

        up(db) {

            db.exec(`
            CREATE TABLE IF NOT EXISTS cajas (
                id                INTEGER PRIMARY KEY AUTOINCREMENT,

                fecha_apertura    TEXT NOT NULL,
                saldo_inicial     REAL NOT NULL DEFAULT 0,

                fecha_cierre      TEXT,

                efectivo_esperado REAL,
                efectivo_real     REAL,
                diferencia        REAL,

                notas_apertura    TEXT,
                notas_cierre      TEXT,

                estado            TEXT NOT NULL DEFAULT 'ABIERTA'
            );
        `);


            const columnas =
                db.pragma(
                    "table_info(movimientos_caja)"
                );


            const agregarColumna =
                (
                    nombre,
                    sql
                ) => {

                    const existe =
                        columnas.some(
                            (columna) =>
                                columna.name ===
                                nombre
                        );


                    if (!existe) {
                        db.exec(sql);
                    }

                };


            agregarColumna(
                "caja_id",
                `
                ALTER TABLE movimientos_caja
                ADD COLUMN caja_id INTEGER
                REFERENCES cajas(id);
            `
            );


            agregarColumna(
                "metodo_pago",
                `
                ALTER TABLE movimientos_caja
                ADD COLUMN metodo_pago TEXT;
            `
            );


            agregarColumna(
                "movimiento_origen_id",
                `
                ALTER TABLE movimientos_caja
                ADD COLUMN movimiento_origen_id INTEGER
                REFERENCES movimientos_caja(id);
            `
            );


            /*
             * Recuperamos el método de pago
             * de las ventas anteriores.
             *
             * Dejamos caja_id NULL porque
             * no inventamos sesiones históricas.
             */

            db.exec(`
            UPDATE movimientos_caja

            SET metodo_pago = (
                SELECT
                    v.metodo_pago

                FROM ventas v

                WHERE
                    v.id =
                    movimientos_caja.venta_id
            )

            WHERE
                metodo_pago IS NULL
                AND venta_id IS NOT NULL;
        `);


            db.exec(`
            CREATE UNIQUE INDEX IF NOT EXISTS
            idx_cajas_unica_abierta
            ON cajas(estado)
            WHERE estado = 'ABIERTA';


            CREATE INDEX IF NOT EXISTS
            idx_cajas_apertura
            ON cajas(fecha_apertura DESC);


            CREATE INDEX IF NOT EXISTS
            idx_movimientos_caja_caja_fecha
            ON movimientos_caja(
                caja_id,
                fecha DESC
            );


            CREATE INDEX IF NOT EXISTS
            idx_movimientos_caja_metodo
            ON movimientos_caja(
                caja_id,
                metodo_pago
            );


            CREATE INDEX IF NOT EXISTS
            idx_movimientos_caja_origen
            ON movimientos_caja(
                movimiento_origen_id
            )
            WHERE movimiento_origen_id
                IS NOT NULL;
        `);

        }
    },
    {
        version: 10,

        name: "gastos-categorias-caja-reversion",

        up(db) {

            db.exec(`
            CREATE TABLE IF NOT EXISTS categorias_gasto (
                id     INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre TEXT NOT NULL,
                activo INTEGER NOT NULL DEFAULT 1
            );


            CREATE UNIQUE INDEX IF NOT EXISTS
            idx_categorias_gasto_nombre_activo
            ON categorias_gasto(
                LOWER(nombre)
            )
            WHERE activo = 1;
        `);


            /*
             * Categorías iniciales.
             */

            const categoriasIniciales = [
                "Mercadería",
                "Servicios",
                "Alquiler",
                "Transporte",
                "Mantenimiento",
                "Limpieza",
                "Impuestos",
                "Insumos",
                "Retiro personal",
                "Otro"
            ];


            const insertarCategoria =
                db.prepare(`
                INSERT OR IGNORE
                INTO categorias_gasto (
                    nombre,
                    activo
                )

                VALUES (?, 1)
            `);


            for (
                const nombre
                of categoriasIniciales
            ) {

                insertarCategoria.run(
                    nombre
                );

            }


            /*
             * Recuperamos categorías que
             * pudieran existir en gastos viejos.
             */

            db.exec(`
            INSERT OR IGNORE
            INTO categorias_gasto (
                nombre,
                activo
            )

            SELECT DISTINCT
                TRIM(categoria),
                1

            FROM gastos

            WHERE
                categoria IS NOT NULL
                AND TRIM(categoria) <> '';
        `);


            const columnas =
                db.pragma(
                    "table_info(gastos)"
                );


            const agregarColumna =
                (
                    nombre,
                    sql
                ) => {

                    const existe =
                        columnas.some(
                            (columna) =>
                                columna.name ===
                                nombre
                        );


                    if (!existe) {
                        db.exec(sql);
                    }

                };


            agregarColumna(
                "categoria_id",
                `
                ALTER TABLE gastos
                ADD COLUMN categoria_id INTEGER
                REFERENCES categorias_gasto(id);
            `
            );


            agregarColumna(
                "metodo_pago",
                `
                ALTER TABLE gastos
                ADD COLUMN metodo_pago TEXT;
            `
            );


            agregarColumna(
                "estado",
                `
                ALTER TABLE gastos
                ADD COLUMN estado TEXT
                NOT NULL
                DEFAULT 'ACTIVO';
            `
            );


            agregarColumna(
                "fecha_reversion",
                `
                ALTER TABLE gastos
                ADD COLUMN fecha_reversion TEXT;
            `
            );


            agregarColumna(
                "motivo_reversion",
                `
                ALTER TABLE gastos
                ADD COLUMN motivo_reversion TEXT;
            `
            );


            agregarColumna(
                "caja_id",
                `
                ALTER TABLE gastos
                ADD COLUMN caja_id INTEGER
                REFERENCES cajas(id);
            `
            );


            agregarColumna(
                "caja_reversion_id",
                `
                ALTER TABLE gastos
                ADD COLUMN caja_reversion_id INTEGER
                REFERENCES cajas(id);
            `
            );


            /*
             * Vinculamos gastos históricos
             * con su categoría.
             */

            db.exec(`
            UPDATE gastos

            SET categoria_id = (
                SELECT cg.id

                FROM categorias_gasto cg

                WHERE
                    LOWER(cg.nombre) =
                    LOWER(gastos.categoria)
                    AND cg.activo = 1

                LIMIT 1
            )

            WHERE categoria_id IS NULL;
        `);


            /*
             * Si hubiese gastos antiguos sin
             * método, no inventamos efectivo:
             * usamos OTRO.
             */

            db.exec(`
            UPDATE gastos

            SET metodo_pago = 'OTRO'

            WHERE
                metodo_pago IS NULL
                OR TRIM(metodo_pago) = '';
        `);


            db.exec(`
            CREATE INDEX IF NOT EXISTS
            idx_gastos_fecha
            ON gastos(fecha DESC);


            CREATE INDEX IF NOT EXISTS
            idx_gastos_estado_fecha
            ON gastos(
                estado,
                fecha DESC
            );


            CREATE INDEX IF NOT EXISTS
            idx_gastos_categoria_fecha
            ON gastos(
                categoria_id,
                fecha DESC
            );


            CREATE INDEX IF NOT EXISTS
            idx_gastos_caja
            ON gastos(caja_id);


            CREATE INDEX IF NOT EXISTS
            idx_movimientos_caja_gasto
            ON movimientos_caja(gasto_id);
        `);

        }
    },
    {
        version: 11,

        name: "compras-integracion-caja",

        up(db) {

            const columnasCompras =
                db.pragma(
                    "table_info(compras)"
                );


            const agregarCompra =
                (nombre, sql) => {

                    const existe =
                        columnasCompras.some(
                            (columna) =>
                                columna.name === nombre
                        );


                    if (!existe) {
                        db.exec(sql);
                    }

                };


            agregarCompra(
                "metodo_pago",
                `
                ALTER TABLE compras
                ADD COLUMN metodo_pago TEXT;
            `
            );


            agregarCompra(
                "caja_id",
                `
                ALTER TABLE compras
                ADD COLUMN caja_id INTEGER
                REFERENCES cajas(id);
            `
            );


            agregarCompra(
                "caja_reversion_id",
                `
                ALTER TABLE compras
                ADD COLUMN caja_reversion_id INTEGER
                REFERENCES cajas(id);
            `
            );


            const columnasCaja =
                db.pragma(
                    "table_info(movimientos_caja)"
                );


            const tieneCompraId =
                columnasCaja.some(
                    (columna) =>
                        columna.name ===
                        "compra_id"
                );


            if (!tieneCompraId) {

                db.exec(`
                ALTER TABLE movimientos_caja
                ADD COLUMN compra_id INTEGER
                REFERENCES compras(id);
            `);

            }


            db.exec(`
            CREATE INDEX IF NOT EXISTS
            idx_compras_caja
            ON compras(caja_id);


            CREATE INDEX IF NOT EXISTS
            idx_movimientos_caja_compra
            ON movimientos_caja(compra_id);
        `);

        }
    },
    {
        version: 12,

        name: "reportes-indices",

        up(db) {

            db.exec(`
            CREATE INDEX IF NOT EXISTS
            idx_compras_estado_fecha
            ON compras(
                estado,
                fecha DESC
            );


            CREATE INDEX IF NOT EXISTS
            idx_movimientos_caja_fecha
            ON movimientos_caja(
                fecha DESC
            );
        `);

        }
    },
    {
        version: 13,

        name: "usuarios-roles-permisos",

        up(db) {

            db.exec(`
            CREATE TABLE IF NOT EXISTS roles (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                clave       TEXT NOT NULL UNIQUE,
                nombre      TEXT NOT NULL,
                descripcion TEXT,
                activo      INTEGER NOT NULL DEFAULT 1,
                sistema     INTEGER NOT NULL DEFAULT 0
            );


            CREATE TABLE IF NOT EXISTS permisos (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                clave       TEXT NOT NULL UNIQUE,
                descripcion TEXT NOT NULL
            );


            CREATE TABLE IF NOT EXISTS roles_permisos (
                rol_id      INTEGER NOT NULL,
                permiso_id  INTEGER NOT NULL,

                PRIMARY KEY (
                    rol_id,
                    permiso_id
                ),

                FOREIGN KEY (rol_id)
                    REFERENCES roles(id),

                FOREIGN KEY (permiso_id)
                    REFERENCES permisos(id)
            );


            CREATE TABLE IF NOT EXISTS usuarios (
                id              INTEGER PRIMARY KEY AUTOINCREMENT,

                usuario         TEXT NOT NULL,
                nombre          TEXT NOT NULL,

                password_hash   TEXT NOT NULL,
                password_salt   TEXT NOT NULL,

                rol_id          INTEGER NOT NULL,

                activo          INTEGER NOT NULL DEFAULT 1,

                ultimo_acceso   TEXT,
                creado_en       TEXT NOT NULL,
                actualizado_en  TEXT NOT NULL,

                FOREIGN KEY (rol_id)
                    REFERENCES roles(id)
            );


            CREATE UNIQUE INDEX IF NOT EXISTS
            idx_usuarios_usuario
            ON usuarios(
                LOWER(usuario)
            );


            CREATE INDEX IF NOT EXISTS
            idx_usuarios_rol_activo
            ON usuarios(
                rol_id,
                activo
            );


            CREATE INDEX IF NOT EXISTS
            idx_roles_permisos_permiso
            ON roles_permisos(
                permiso_id
            );
        `);


            const insertarPermiso =
                db.prepare(`
                INSERT OR IGNORE
                INTO permisos (
                    clave,
                    descripcion
                )
                VALUES (?, ?)
            `);


            const permisos = [

                ["categorias.ver", "Ver categorías"],
                ["categorias.modificar", "Modificar categorías"],

                ["productos.ver", "Ver productos"],
                ["productos.modificar", "Modificar productos"],

                ["stock.ver", "Ver stock"],
                ["stock.ajustar", "Realizar ajustes de stock"],

                ["lista_compras.ver", "Ver lista de compras"],
                ["lista_compras.modificar", "Modificar lista de compras"],

                ["proveedores.ver", "Ver proveedores"],
                ["proveedores.modificar", "Modificar proveedores"],

                ["compras.ver", "Ver compras"],
                ["compras.crear", "Registrar compras"],
                ["compras.revertir", "Revertir compras"],

                ["precios.ver", "Ver precios"],
                ["precios.modificar", "Modificar precios"],

                ["ventas.ver", "Ver ventas"],
                ["ventas.crear", "Registrar ventas"],
                ["ventas.revertir", "Revertir ventas"],

                ["caja.ver", "Ver caja"],
                ["caja.abrir", "Abrir caja"],
                ["caja.cerrar", "Cerrar caja"],
                ["caja.movimiento", "Crear movimientos manuales"],
                ["caja.revertir", "Revertir movimientos manuales"],

                ["gastos.ver", "Ver gastos"],
                ["gastos.crear", "Registrar gastos"],
                ["gastos.revertir", "Revertir gastos"],

                ["reportes.ver", "Ver reportes"],
                ["reportes.exportar", "Exportar reportes"],

                ["usuarios.ver", "Ver usuarios"],
                ["usuarios.crear", "Crear usuarios"],
                ["usuarios.modificar", "Modificar usuarios"],
                ["usuarios.desactivar", "Activar o desactivar usuarios"],

                ["roles.ver", "Ver roles"],
                ["roles.modificar", "Modificar permisos de roles"]

            ];


            for (
                const permiso
                of permisos
            ) {

                insertarPermiso.run(
                    permiso[0],
                    permiso[1]
                );

            }


            const insertarRol =
                db.prepare(`
                INSERT OR IGNORE
                INTO roles (
                    clave,
                    nombre,
                    descripcion,
                    activo,
                    sistema
                )
                VALUES (?, ?, ?, 1, ?)
            `);


            insertarRol.run(
                "ADMIN",
                "Administrador",
                "Acceso completo al sistema.",
                1
            );


            insertarRol.run(
                "ENCARGADO",
                "Encargado",
                "Gestión comercial sin administración de usuarios.",
                1
            );


            insertarRol.run(
                "CAJERO",
                "Cajero",
                "Ventas y operación básica de caja.",
                1
            );


            insertarRol.run(
                "CONSULTA",
                "Consulta",
                "Acceso de sólo consulta.",
                1
            );


            /*
             * Administrador:
             * todos los permisos.
             */

            db.exec(`
            INSERT OR IGNORE
            INTO roles_permisos (
                rol_id,
                permiso_id
            )

            SELECT
                r.id,
                p.id

            FROM roles r
            CROSS JOIN permisos p

            WHERE r.clave = 'ADMIN';
        `);


            /*
             * Encargado:
             * todo excepto usuarios y roles.
             */

            db.exec(`
            INSERT OR IGNORE
            INTO roles_permisos (
                rol_id,
                permiso_id
            )

            SELECT
                r.id,
                p.id

            FROM roles r
            CROSS JOIN permisos p

            WHERE
                r.clave = 'ENCARGADO'

                AND p.clave NOT LIKE
                    'usuarios.%'

                AND p.clave NOT LIKE
                    'roles.%';
        `);


            /*
             * Cajero.
             */

            const permisosCajero = [
                "productos.ver",
                "stock.ver",
                "ventas.ver",
                "ventas.crear",
                "caja.ver",
                "caja.abrir",
                "caja.cerrar"
            ];


            const asignarPermiso =
                db.prepare(`
                INSERT OR IGNORE
                INTO roles_permisos (
                    rol_id,
                    permiso_id
                )

                SELECT
                    r.id,
                    p.id

                FROM roles r
                INNER JOIN permisos p
                    ON p.clave = ?

                WHERE r.clave = ?
            `);


            for (
                const permiso
                of permisosCajero
            ) {

                asignarPermiso.run(
                    permiso,
                    "CAJERO"
                );

            }


            const permisosConsulta = [
                "productos.ver",
                "stock.ver",
                "reportes.ver"
            ];


            for (
                const permiso
                of permisosConsulta
            ) {

                asignarPermiso.run(
                    permiso,
                    "CONSULTA"
                );

            }

        }
    },
    {
        version: 14,

        name: "ventas-efectivo-vuelto",

        up(db) {

            const columnas =
                db.pragma(
                    "table_info(ventas)"
                );


            const existe =
                (nombre) =>
                    columnas.some(
                        (columna) =>
                            columna.name ===
                            nombre
                    );


            if (
                !existe(
                    "efectivo_recibido"
                )
            ) {

                db.exec(`
                ALTER TABLE ventas
                ADD COLUMN
                efectivo_recibido REAL;
            `);

            }


            if (
                !existe(
                    "vuelto"
                )
            ) {

                db.exec(`
                ALTER TABLE ventas
                ADD COLUMN
                vuelto REAL;
            `);

            }

        }
    },
    {
        version: 15,

        name: "auditoria",

        up(db) {

            db.exec(`
            CREATE TABLE IF NOT EXISTS auditoria (
                id              INTEGER PRIMARY KEY AUTOINCREMENT,

                fecha           TEXT NOT NULL,

                usuario_id      INTEGER,

                usuario         TEXT,
                usuario_nombre  TEXT,

                modulo          TEXT NOT NULL,
                accion          TEXT NOT NULL,

                entidad         TEXT,
                entidad_id      INTEGER,

                descripcion     TEXT,

                detalles_json   TEXT,

                FOREIGN KEY (usuario_id)
                    REFERENCES usuarios(id)
                    ON DELETE SET NULL
            );


            CREATE INDEX IF NOT EXISTS
            idx_auditoria_fecha
            ON auditoria(
                fecha DESC
            );


            CREATE INDEX IF NOT EXISTS
            idx_auditoria_usuario_fecha
            ON auditoria(
                usuario_id,
                fecha DESC
            );


            CREATE INDEX IF NOT EXISTS
            idx_auditoria_modulo_fecha
            ON auditoria(
                modulo,
                fecha DESC
            );


            CREATE INDEX IF NOT EXISTS
            idx_auditoria_entidad
            ON auditoria(
                entidad,
                entidad_id
            );
        `);


            /*
             * Nuevo permiso.
             */

            db.prepare(`
            INSERT OR IGNORE
            INTO permisos (
                clave,
                descripcion
            )

            VALUES (
                ?,
                ?
            )
        `).run(
                "auditoria.ver",
                "Ver auditoría del sistema"
            );


            /*
             * Como ADMIN fue creado antes,
             * tenemos que asignarle explícitamente
             * este nuevo permiso.
             */

            db.exec(`
            INSERT OR IGNORE
            INTO roles_permisos (
                rol_id,
                permiso_id
            )

            SELECT
                r.id,
                p.id

            FROM roles r

            INNER JOIN permisos p
                ON p.clave =
                    'auditoria.ver'

            WHERE
                r.clave =
                    'ADMIN';
        `);

        }
    },
    {
        version: 16,
        name: "ofertas-y-descuentos-ventas",

        up(db) {

            db.exec(`
            CREATE TABLE IF NOT EXISTS ofertas (
                id              INTEGER PRIMARY KEY AUTOINCREMENT,

                nombre          TEXT NOT NULL,

                tipo            TEXT NOT NULL,

                valor           REAL NOT NULL,

                fecha_desde     TEXT NOT NULL,
                fecha_hasta     TEXT NOT NULL,

                activo          INTEGER NOT NULL DEFAULT 1,

                creado_en       TEXT NOT NULL,
                actualizado_en  TEXT NOT NULL,

                CHECK (
                    tipo IN (
                        'PORCENTAJE',
                        'PRECIO_FIJO'
                    )
                ),

                CHECK (
                    valor > 0
                ),

                CHECK (
                    fecha_hasta >
                    fecha_desde
                )
            );


            CREATE TABLE IF NOT EXISTS ofertas_productos (
                oferta_id   INTEGER NOT NULL,
                producto_id INTEGER NOT NULL,

                PRIMARY KEY (
                    oferta_id,
                    producto_id
                ),

                FOREIGN KEY (oferta_id)
                    REFERENCES ofertas(id)
                    ON DELETE CASCADE,

                FOREIGN KEY (producto_id)
                    REFERENCES productos(id)
            );


            CREATE INDEX IF NOT EXISTS
            idx_ofertas_vigencia
            ON ofertas (
                activo,
                fecha_desde,
                fecha_hasta
            );


            CREATE INDEX IF NOT EXISTS
            idx_ofertas_productos_producto
            ON ofertas_productos (
                producto_id,
                oferta_id
            );
        `);


            /*
             * Snapshot de oferta en cada
             * ítem vendido.
             */

            const columnas =
                db.pragma(
                    "table_info(items_venta)"
                );


            const existe =
                (nombre) =>
                    columnas.some(
                        (columna) =>
                            columna.name ===
                            nombre
                    );


            if (
                !existe(
                    "oferta_id"
                )
            ) {

                db.exec(`
                ALTER TABLE items_venta
                ADD COLUMN oferta_id INTEGER
                REFERENCES ofertas(id);
            `);

            }


            if (
                !existe(
                    "oferta_nombre"
                )
            ) {

                db.exec(`
                ALTER TABLE items_venta
                ADD COLUMN oferta_nombre TEXT;
            `);

            }


            if (
                !existe(
                    "precio_lista"
                )
            ) {

                db.exec(`
                ALTER TABLE items_venta
                ADD COLUMN precio_lista REAL
                NOT NULL DEFAULT 0;
            `);

            }


            if (
                !existe(
                    "descuento_unitario"
                )
            ) {

                db.exec(`
                ALTER TABLE items_venta
                ADD COLUMN descuento_unitario REAL
                NOT NULL DEFAULT 0;
            `);

            }


            /*
             * Ventas anteriores:
             * precio_lista = precio que realmente
             * tenían en ese momento.
             */

            db.exec(`
            UPDATE items_venta

            SET precio_lista =
                precio_unitario

            WHERE precio_lista = 0;
        `);


            /*
             * Permisos.
             */

            const insertarPermiso =
                db.prepare(`
                INSERT OR IGNORE
                INTO permisos (
                    clave,
                    descripcion
                )

                VALUES (?, ?)
            `);


            insertarPermiso.run(
                "ofertas.ver",
                "Ver ofertas"
            );


            insertarPermiso.run(
                "ofertas.modificar",
                "Crear y modificar ofertas"
            );


            /*
             * Administrador y Encargado
             * pueden administrar ofertas.
             */

            db.exec(`
            INSERT OR IGNORE
            INTO roles_permisos (
                rol_id,
                permiso_id
            )

            SELECT
                r.id,
                p.id

            FROM roles r

            CROSS JOIN permisos p

            WHERE
                r.clave IN (
                    'ADMIN',
                    'ENCARGADO'
                )

                AND p.clave IN (
                    'ofertas.ver',
                    'ofertas.modificar'
                );
        `);

        }
    },
    {
        version: 17,

        name: "ofertas-combo",

        up(db) {

            db.exec(`
            CREATE TABLE IF NOT EXISTS ofertas_combo (
                id INTEGER PRIMARY KEY AUTOINCREMENT,

                nombre TEXT NOT NULL,

                precio_combo REAL NOT NULL,

                fecha_desde TEXT NOT NULL,
                fecha_hasta TEXT NOT NULL,

                activo INTEGER NOT NULL DEFAULT 1,

                creado_en TEXT NOT NULL,
                actualizado_en TEXT NOT NULL,

                CHECK (
                    precio_combo > 0
                ),

                CHECK (
                    fecha_hasta >
                    fecha_desde
                )
            );


            CREATE TABLE IF NOT EXISTS ofertas_combo_productos (
                combo_id INTEGER NOT NULL,

                producto_id INTEGER NOT NULL,

                cantidad INTEGER NOT NULL DEFAULT 1,

                PRIMARY KEY (
                    combo_id,
                    producto_id
                ),

                FOREIGN KEY (combo_id)
                    REFERENCES ofertas_combo(id)
                    ON DELETE CASCADE,

                FOREIGN KEY (producto_id)
                    REFERENCES productos(id),

                CHECK (
                    cantidad > 0
                )
            );


            CREATE INDEX IF NOT EXISTS
            idx_ofertas_combo_vigencia
            ON ofertas_combo (
                activo,
                fecha_desde,
                fecha_hasta
            );

            CREATE TABLE IF NOT EXISTS combos_venta (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    venta_id INTEGER NOT NULL,

    combo_id INTEGER,

    combo_nombre TEXT NOT NULL,

    cantidad INTEGER NOT NULL,

    precio_unitario REAL NOT NULL,

    subtotal REAL NOT NULL,

    FOREIGN KEY (venta_id)
        REFERENCES ventas(id),

    FOREIGN KEY (combo_id)
        REFERENCES ofertas_combo(id)
);


CREATE TABLE IF NOT EXISTS combos_venta_productos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,

    combo_venta_id INTEGER NOT NULL,

    producto_id INTEGER NOT NULL,

    producto_nombre TEXT NOT NULL,
categoria_id       INTEGER,
    categoria_nombre   TEXT,
    cantidad INTEGER NOT NULL,

    costo_unitario REAL NOT NULL,
    

    FOREIGN KEY (combo_venta_id)
        REFERENCES combos_venta(id),

    FOREIGN KEY (producto_id)
        REFERENCES productos(id)
);

            CREATE INDEX IF NOT EXISTS
            idx_ofertas_combo_producto
            ON ofertas_combo_productos (
                producto_id,
                combo_id
            );
        `);

        }
    },
    {
        version: 18,

        name: "ofertas-combo-reglas-dinamicas",

        up(db) {
            const columnas =
                db.pragma(
                    "table_info(ofertas_combo)"
                );


            const nombres =
                new Set(
                    columnas.map(
                        (columna) =>
                            columna.name
                    )
                );


            if (
                !nombres.has(
                    "modo_precio"
                )
            ) {

                db.exec(`
                ALTER TABLE ofertas_combo
                ADD COLUMN modo_precio TEXT
                    NOT NULL
                    DEFAULT 'FIJO'
                    CHECK (
                        modo_precio IN (
                            'FIJO',
                            'DESCUENTO_PORCENTAJE',
                            'PAGA_UNIDADES'
                        )
                    );
            `);

            }


            if (
                !nombres.has(
                    "valor_regla"
                )
            ) {

                db.exec(`
                ALTER TABLE ofertas_combo
                ADD COLUMN valor_regla REAL
                    CHECK (
                        valor_regla IS NULL
                        OR valor_regla > 0
                    );
            `);

            }

        }
    },
    {
        version: 19,

        name: "alcance-descuento-combos",

        up(db) {

            const columnas =
                db.pragma(
                    "table_info(ofertas_combo)"
                );


            const existe =
                columnas.some(
                    (columna) =>
                        columna.name ===
                        "alcance_descuento"
                );


            if (!existe) {

                db.exec(`
                ALTER TABLE ofertas_combo
                ADD COLUMN alcance_descuento TEXT
                    NOT NULL
                    DEFAULT 'TOTAL_COMBO'
                    CHECK (
                        alcance_descuento IN (
                            'TOTAL_COMBO',
                            'ULTIMA_UNIDAD'
                        )
                    );
            `);

            }

        }
    },
    {
    version: 20,

    name: "vista-detalle-productos-vendidos",

    up(db) {

        db.exec(`
            DROP VIEW IF EXISTS
            ventas_detalle_productos;


            CREATE VIEW
            ventas_detalle_productos
            AS

            WITH combo_componentes AS (

                SELECT
                    cv.id
                        AS combo_venta_id,

                    cv.venta_id,

                    v.fecha,
                    v.estado,

                    cvp.producto_id,
                    cvp.cantidad,
                    cvp.costo_unitario,

                    cv.subtotal
                        AS combo_subtotal,

                    COALESCE(
                        (
                            SELECT
                                ph.precio_venta

                            FROM precios ph

                            WHERE
                                ph.producto_id =
                                    cvp.producto_id

                                AND ph.fecha_desde <=
                                    v.fecha

                                AND (
                                    ph.fecha_hasta
                                        IS NULL

                                    OR

                                    ph.fecha_hasta >
                                        v.fecha
                                )

                            ORDER BY
                                ph.fecha_desde DESC,
                                ph.id DESC

                            LIMIT 1
                        ),
                        0
                    ) AS precio_lista_unitario

                FROM combos_venta cv

                INNER JOIN ventas v
                    ON v.id =
                        cv.venta_id

                INNER JOIN combos_venta_productos cvp
                    ON cvp.combo_venta_id =
                        cv.id

            ),

            combo_base AS (

                SELECT
                    *,

                    precio_lista_unitario *
                    cantidad
                        AS valor_lista,

                    SUM(
                        precio_lista_unitario *
                        cantidad
                    ) OVER (
                        PARTITION BY
                            combo_venta_id
                    )
                        AS valor_lista_combo,

                    SUM(
                        cantidad
                    ) OVER (
                        PARTITION BY
                            combo_venta_id
                    )
                        AS unidades_combo

                FROM combo_componentes

            ),

            combo_asignado AS (

                SELECT
                    *,

                    CASE

                        WHEN
                            valor_lista_combo >
                            0

                        THEN
                            combo_subtotal *
                            valor_lista /
                            valor_lista_combo


                        WHEN
                            unidades_combo >
                            0

                        THEN
                            combo_subtotal *
                            cantidad /
                            unidades_combo


                        ELSE 0

                    END
                        AS facturacion_asignada

                FROM combo_base

            )


            SELECT
                iv.venta_id,

                v.fecha,
                v.estado,

                iv.producto_id,

                iv.cantidad,

                iv.subtotal
                    AS facturacion,

                iv.costo_unitario *
                iv.cantidad
                    AS costo_total,

                iv.subtotal -
                (
                    iv.costo_unitario *
                    iv.cantidad
                )
                    AS margen_bruto,

                'ITEM'
                    AS origen,

                NULL
                    AS combo_venta_id

            FROM items_venta iv

            INNER JOIN ventas v
                ON v.id =
                    iv.venta_id


            UNION ALL


            SELECT
                ca.venta_id,

                ca.fecha,
                ca.estado,

                ca.producto_id,

                ca.cantidad,

                ca.facturacion_asignada
                    AS facturacion,

                ca.costo_unitario *
                ca.cantidad
                    AS costo_total,

                ca.facturacion_asignada -
                (
                    ca.costo_unitario *
                    ca.cantidad
                )
                    AS margen_bruto,

                'COMBO'
                    AS origen,

                ca.combo_venta_id

            FROM combo_asignado ca;
        `);

    }
},
{
    version: 21,

    name: "categoria-historica-ventas",

    up(db) {

        const columnasItems =
            new Set(
                db.pragma(
                    "table_info(items_venta)"
                ).map(
                    (columna) =>
                        columna.name
                )
            );


        if (
            !columnasItems.has(
                "categoria_id"
            )
        ) {

            db.exec(`
                ALTER TABLE items_venta
                ADD COLUMN categoria_id INTEGER;
            `);

        }


        if (
            !columnasItems.has(
                "categoria_nombre"
            )
        ) {

            db.exec(`
                ALTER TABLE items_venta
                ADD COLUMN categoria_nombre TEXT;
            `);

        }


        const columnasCombo =
            new Set(
                db.pragma(
                    "table_info(combos_venta_productos)"
                ).map(
                    (columna) =>
                        columna.name
                )
            );


        if (
            !columnasCombo.has(
                "categoria_id"
            )
        ) {

            db.exec(`
                ALTER TABLE combos_venta_productos
                ADD COLUMN categoria_id INTEGER;
            `);

        }


        if (
            !columnasCombo.has(
                "categoria_nombre"
            )
        ) {

            db.exec(`
                ALTER TABLE combos_venta_productos
                ADD COLUMN categoria_nombre TEXT;
            `);

        }


        db.exec(`
            CREATE TABLE IF NOT EXISTS
            productos_categoria_historial (

                id INTEGER
                    PRIMARY KEY AUTOINCREMENT,

                producto_id INTEGER
                    NOT NULL,

                categoria_id INTEGER,

                categoria_nombre TEXT
                    NOT NULL,

                fecha_desde TEXT
                    NOT NULL,

                fecha_hasta TEXT,

                FOREIGN KEY (
                    producto_id
                )
                    REFERENCES productos(id)
            );


            CREATE INDEX IF NOT EXISTS
            idx_producto_categoria_historial_fecha
            ON productos_categoria_historial (
                producto_id,
                fecha_desde,
                fecha_hasta
            );


            CREATE UNIQUE INDEX IF NOT EXISTS
            idx_producto_categoria_historial_actual
            ON productos_categoria_historial (
                producto_id
            )
            WHERE fecha_hasta IS NULL;


            /*
             * Historial anterior a esta migración:
             * no podemos saber con certeza si
             * un producto cambió de categoría.
             *
             * Usamos su categoría actual como
             * mejor aproximación.
             */

            INSERT INTO productos_categoria_historial (
                producto_id,
                categoria_id,
                categoria_nombre,
                fecha_desde,
                fecha_hasta
            )

            SELECT
                p.id,
                p.categoria_id,

                COALESCE(
                    c.nombre,
                    'Sin categoría'
                ),

                '1970-01-01T00:00:00.000Z',

                NULL

            FROM productos p

            LEFT JOIN categorias c
                ON c.id =
                    p.categoria_id

            WHERE NOT EXISTS (

                SELECT 1

                FROM productos_categoria_historial h

                WHERE
                    h.producto_id =
                        p.id

                    AND h.fecha_hasta
                        IS NULL
            );


            /*
             * Snapshot de las ventas anteriores.
             */

            UPDATE items_venta

            SET
                categoria_id = (
                    SELECT
                        p.categoria_id

                    FROM productos p

                    WHERE
                        p.id =
                            items_venta.producto_id
                ),

                categoria_nombre =
                    COALESCE(
                        (
                            SELECT
                                c.nombre

                            FROM productos p

                            LEFT JOIN categorias c
                                ON c.id =
                                    p.categoria_id

                            WHERE
                                p.id =
                                    items_venta.producto_id
                        ),
                        'Sin categoría'
                    )

            WHERE
                categoria_nombre IS NULL;


            UPDATE combos_venta_productos

            SET
                categoria_id = (
                    SELECT
                        p.categoria_id

                    FROM productos p

                    WHERE
                        p.id =
                            combos_venta_productos.producto_id
                ),

                categoria_nombre =
                    COALESCE(
                        (
                            SELECT
                                c.nombre

                            FROM productos p

                            LEFT JOIN categorias c
                                ON c.id =
                                    p.categoria_id

                            WHERE
                                p.id =
                                    combos_venta_productos.producto_id
                        ),
                        'Sin categoría'
                    )

            WHERE
                categoria_nombre IS NULL;


            DROP VIEW IF EXISTS
            ventas_detalle_productos;


            CREATE VIEW
            ventas_detalle_productos
            AS

            WITH combo_componentes AS (

                SELECT
                    cv.id
                        AS combo_venta_id,

                    cv.venta_id,

                    v.fecha,
                    v.estado,

                    cvp.producto_id,

                    cvp.categoria_id,
                    cvp.categoria_nombre,

                    cvp.cantidad,
                    cvp.costo_unitario,

                    cv.subtotal
                        AS combo_subtotal,

                    COALESCE(
                        (
                            SELECT
                                ph.precio_venta

                            FROM precios ph

                            WHERE
                                ph.producto_id =
                                    cvp.producto_id

                                AND ph.fecha_desde <=
                                    v.fecha

                                AND (
                                    ph.fecha_hasta IS NULL
                                    OR
                                    ph.fecha_hasta >
                                        v.fecha
                                )

                            ORDER BY
                                ph.fecha_desde DESC,
                                ph.id DESC

                            LIMIT 1
                        ),
                        0
                    )
                        AS precio_lista_unitario

                FROM combos_venta cv

                INNER JOIN ventas v
                    ON v.id =
                        cv.venta_id

                INNER JOIN combos_venta_productos cvp
                    ON cvp.combo_venta_id =
                        cv.id

            ),

            combo_base AS (

                SELECT
                    *,

                    precio_lista_unitario *
                    cantidad
                        AS valor_lista,

                    SUM(
                        precio_lista_unitario *
                        cantidad
                    ) OVER (
                        PARTITION BY
                            combo_venta_id
                    )
                        AS valor_lista_combo,

                    SUM(
                        cantidad
                    ) OVER (
                        PARTITION BY
                            combo_venta_id
                    )
                        AS unidades_combo

                FROM combo_componentes

            ),

            combo_asignado AS (

                SELECT
                    *,

                    CASE

                        WHEN
                            valor_lista_combo > 0

                        THEN
                            combo_subtotal *
                            valor_lista /
                            valor_lista_combo

                        WHEN
                            unidades_combo > 0

                        THEN
                            combo_subtotal *
                            cantidad /
                            unidades_combo

                        ELSE 0

                    END
                        AS facturacion_asignada

                FROM combo_base
            )

            SELECT
                iv.venta_id,
                v.fecha,
                v.estado,

                iv.producto_id,

                iv.categoria_id,

                COALESCE(
                    iv.categoria_nombre,
                    'Sin categoría'
                )
                    AS categoria_nombre,

                iv.cantidad,

                iv.subtotal
                    AS facturacion,

                iv.costo_unitario *
                iv.cantidad
                    AS costo_total,

                iv.subtotal -
                (
                    iv.costo_unitario *
                    iv.cantidad
                )
                    AS margen_bruto,

                'ITEM'
                    AS origen,

                NULL
                    AS combo_venta_id

            FROM items_venta iv

            INNER JOIN ventas v
                ON v.id =
                    iv.venta_id


            UNION ALL


            SELECT
                ca.venta_id,
                ca.fecha,
                ca.estado,

                ca.producto_id,

                ca.categoria_id,

                COALESCE(
                    ca.categoria_nombre,
                    'Sin categoría'
                )
                    AS categoria_nombre,

                ca.cantidad,

                ca.facturacion_asignada,

                ca.costo_unitario *
                ca.cantidad,

                ca.facturacion_asignada -
                (
                    ca.costo_unitario *
                    ca.cantidad
                ),

                'COMBO',

                ca.combo_venta_id

            FROM combo_asignado ca;
        `);

    }
},
{
    version: 22,

    name: "permiso-backup-restauracion",

    up(db) {

        db.prepare(`
            INSERT OR IGNORE
            INTO permisos (
                clave,
                descripcion
            )
            VALUES (?, ?)
        `).run(
            "sistema.backup",
            "Crear y restaurar copias de seguridad"
        );


        /*
         * El administrador recibe
         * el permiso automáticamente.
         */

        db.exec(`
            INSERT OR IGNORE
            INTO roles_permisos (
                rol_id,
                permiso_id
            )

            SELECT
                r.id,
                p.id

            FROM roles r

            INNER JOIN permisos p
                ON p.clave =
                    'sistema.backup'

            WHERE
                r.clave =
                    'ADMIN';
        `);

    }
},
{
    version: 23,

    name: "atribucion-ventas-usuarios",

    up(db) {

        const columnasVentas =
            new Set(
                db.pragma(
                    "table_info(ventas)"
                ).map(
                    columna => columna.name
                )
            );

        // Agregar usuario_id
        if (!columnasVentas.has("usuario_id")) {

            db.exec(`
                ALTER TABLE ventas
                ADD COLUMN usuario_id INTEGER
                REFERENCES usuarios(id)
                ON DELETE SET NULL;
            `);

        }

        // Agregar nombre histórico
        if (!columnasVentas.has("usuario_nombre")) {

            db.exec(`
                ALTER TABLE ventas
                ADD COLUMN usuario_nombre TEXT;
            `);

        }

        /*
         * Recuperar ventas anteriores
         * utilizando los registros de auditoría.
         */

        db.exec(`

            UPDATE ventas

            SET

                usuario_id = COALESCE(
                    usuario_id,
                    (
                        SELECT a.usuario_id
                        FROM auditoria a

                        WHERE
                            a.modulo = 'VENTAS'
                            AND a.accion = 'CREAR'
                            AND a.entidad = 'venta'
                            AND a.entidad_id = ventas.id

                        ORDER BY a.id ASC
                        LIMIT 1
                    )
                ),

                usuario_nombre = COALESCE(
                    usuario_nombre,
                    (
                        SELECT COALESCE(
                            NULLIF(a.usuario_nombre, ''),
                            NULLIF(a.usuario, '')
                        )

                        FROM auditoria a

                        WHERE
                            a.modulo = 'VENTAS'
                            AND a.accion = 'CREAR'
                            AND a.entidad = 'venta'
                            AND a.entidad_id = ventas.id

                        ORDER BY a.id ASC
                        LIMIT 1
                    )
                )

            WHERE EXISTS (

                SELECT 1
                FROM auditoria a

                WHERE
                    a.modulo = 'VENTAS'
                    AND a.accion = 'CREAR'
                    AND a.entidad = 'venta'
                    AND a.entidad_id = ventas.id

            );

        `);

        // Índice para consultas por usuario y fecha

        db.exec(`
            CREATE INDEX IF NOT EXISTS
            idx_ventas_usuario_fecha

            ON ventas(
                usuario_id,
                fecha DESC
            );
        `);

    }
},
{
    version: 24,

    name: "reparar-atribucion-ventas-usuarios",

    up(db) {

        /*
         * Recuperar la atribución de ventas registradas
         * que quedaron sin usuario_id o usuario_nombre.
         *
         * Se utilizan los registros de auditoría de cada venta.
         */

        db.exec(`

            UPDATE ventas

            SET

                usuario_id = COALESCE(
                    usuario_id,
                    (
                        SELECT a.usuario_id

                        FROM auditoria a

                        WHERE
                            a.modulo = 'VENTAS'
                            AND a.accion = 'CREAR'
                            AND a.entidad = 'venta'
                            AND a.entidad_id = ventas.id
                            AND a.usuario_id IS NOT NULL

                        ORDER BY
                            a.id ASC

                        LIMIT 1
                    )
                ),

                usuario_nombre = COALESCE(
                    NULLIF(
                        TRIM(usuario_nombre),
                        ''
                    ),
                    (
                        SELECT COALESCE(

                            NULLIF(
                                TRIM(a.usuario_nombre),
                                ''
                            ),

                            NULLIF(
                                TRIM(a.usuario),
                                ''
                            )

                        )

                        FROM auditoria a

                        WHERE
                            a.modulo = 'VENTAS'
                            AND a.accion = 'CREAR'
                            AND a.entidad = 'venta'
                            AND a.entidad_id = ventas.id

                        ORDER BY
                            a.id ASC

                        LIMIT 1
                    )
                )

            WHERE

                (
                    usuario_id IS NULL

                    OR NULLIF(
                        TRIM(usuario_nombre),
                        ''
                    ) IS NULL
                )

                AND EXISTS (

                    SELECT 1

                    FROM auditoria a

                    WHERE
                        a.modulo = 'VENTAS'
                        AND a.accion = 'CREAR'
                        AND a.entidad = 'venta'
                        AND a.entidad_id = ventas.id

                );

        `);

    }
},

{
    version: 25,

    name: "historial-liquidaciones-sueldos",

    up(db) {

        db.exec(`
            CREATE TABLE IF NOT EXISTS liquidaciones_sueldo (
                id INTEGER PRIMARY KEY AUTOINCREMENT,

                usuario_id INTEGER
                    REFERENCES usuarios(id)
                    ON DELETE SET NULL,

                usuario_nombre TEXT NOT NULL,

                desde TEXT NOT NULL,
                hasta TEXT NOT NULL,

                dias_actividad INTEGER NOT NULL DEFAULT 0,

                facturacion_total REAL NOT NULL DEFAULT 0,

                total_liquidacion REAL NOT NULL DEFAULT 0,

                fecha_registro TEXT NOT NULL DEFAULT (
                    strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                ),

                observaciones TEXT
            );

            CREATE INDEX IF NOT EXISTS
                idx_liquidaciones_usuario_fecha

            ON liquidaciones_sueldo (
                usuario_id,
                fecha_registro DESC
            );

            CREATE INDEX IF NOT EXISTS
                idx_liquidaciones_periodo

            ON liquidaciones_sueldo (
                desde,
                hasta
            );


            CREATE TABLE IF NOT EXISTS liquidaciones_sueldo_detalles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,

                liquidacion_id INTEGER NOT NULL
                    REFERENCES liquidaciones_sueldo(id)
                    ON DELETE CASCADE,

                concepto TEXT NOT NULL,

                porcentaje REAL NOT NULL,

                facturacion_base REAL NOT NULL DEFAULT 0,

                importe REAL NOT NULL DEFAULT 0
            );

            CREATE INDEX IF NOT EXISTS
                idx_liquidaciones_detalles_liquidacion

            ON liquidaciones_sueldo_detalles (
                liquidacion_id
            );


            CREATE TABLE IF NOT EXISTS liquidaciones_sueldo_detalle_categorias (
                id INTEGER PRIMARY KEY AUTOINCREMENT,

                detalle_id INTEGER NOT NULL
                    REFERENCES liquidaciones_sueldo_detalles(id)
                    ON DELETE CASCADE,

                categoria_id INTEGER,

                categoria_nombre TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS
                idx_liquidaciones_categorias_detalle

            ON liquidaciones_sueldo_detalle_categorias (
                detalle_id
            );
        `);

    }
},

{
    version: 26,

    name: "liquidaciones-sueldos-multiples-empleados-margen",

    up(db) {

        db.exec(`
            CREATE TABLE IF NOT EXISTS liquidaciones_sueldo_periodos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,

                desde TEXT NOT NULL,
                hasta TEXT NOT NULL,

                facturacion_total REAL NOT NULL DEFAULT 0,
                costo_total REAL NOT NULL DEFAULT 0,
                margen_bruto_total REAL NOT NULL DEFAULT 0,

                fecha_registro TEXT NOT NULL DEFAULT (
                    strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                ),

                observaciones TEXT
            );

            CREATE TABLE IF NOT EXISTS liquidaciones_sueldo_periodo_categorias (
                id INTEGER PRIMARY KEY AUTOINCREMENT,

                periodo_id INTEGER NOT NULL
                    REFERENCES liquidaciones_sueldo_periodos(id)
                    ON DELETE CASCADE,

                categoria_id INTEGER,

                categoria_nombre TEXT NOT NULL,

                facturacion REAL NOT NULL DEFAULT 0,
                costo_total REAL NOT NULL DEFAULT 0,
                margen_bruto REAL NOT NULL DEFAULT 0
            );

            CREATE INDEX IF NOT EXISTS
                idx_liquidaciones_periodo_categorias_periodo

            ON liquidaciones_sueldo_periodo_categorias (
                periodo_id
            );
        `);


        const agregarColumna = (tabla, nombre, definicion) => {

            const columnas = db.pragma(
                `table_info(${tabla})`
            );

            const existe = columnas.some(
                columna => columna.name === nombre
            );

            if (!existe) {
                db.exec(`
                    ALTER TABLE ${tabla}
                    ADD COLUMN ${definicion};
                `);
            }

        };


        agregarColumna(
            "liquidaciones_sueldo",
            "periodo_id",
            "periodo_id INTEGER REFERENCES liquidaciones_sueldo_periodos(id) ON DELETE SET NULL"
        );

        agregarColumna(
            "liquidaciones_sueldo",
            "costo_total",
            "costo_total REAL NOT NULL DEFAULT 0"
        );

        agregarColumna(
            "liquidaciones_sueldo",
            "margen_bruto_total",
            "margen_bruto_total REAL NOT NULL DEFAULT 0"
        );


        agregarColumna(
            "liquidaciones_sueldo_detalles",
            "categoria_id",
            "categoria_id INTEGER"
        );

        agregarColumna(
            "liquidaciones_sueldo_detalles",
            "categoria_nombre",
            "categoria_nombre TEXT"
        );

        agregarColumna(
            "liquidaciones_sueldo_detalles",
            "margen_bruto_base",
            "margen_bruto_base REAL NOT NULL DEFAULT 0"
        );


        db.exec(`
            CREATE INDEX IF NOT EXISTS
                idx_liquidaciones_sueldo_periodo_id

            ON liquidaciones_sueldo (
                periodo_id
            );

            CREATE INDEX IF NOT EXISTS
                idx_liquidaciones_sueldo_detalles_categoria

            ON liquidaciones_sueldo_detalles (
                categoria_id
            );
        `);

    }
},

];
export const LATEST_SCHEMA_VERSION =
    migrations.reduce(
        (maximo, migration) =>
            Math.max(
                maximo,
                migration.version
            ),
        0
    );


export function runMigrations(db) {

    const versionActual =
        db.pragma(
            "user_version",
            {
                simple: true
            }
        );


    const pendientes =
        migrations.filter(
            (migration) =>
                migration.version >
                versionActual
        );


    for (
        const migration
        of pendientes
    ) {

        const ejecutar =
            db.transaction(() => {

                migration.up(db);

                db.pragma(
                    `user_version = ${migration.version
                    }`
                );

            });


        ejecutar();

        console.log(
            `Migración ${migration.version}: ${migration.name}`
        );

    }


}