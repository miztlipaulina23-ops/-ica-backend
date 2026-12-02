-- ============================================================
-- idca· Base de datos v2.0 (adaptada a las páginas web)
-- OJO: este script BORRA y recrea la base "idca_db".
-- ============================================================
DROP DATABASE IF EXISTS idca_db;
CREATE DATABASE idca_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE idca_db;

-- Contador de lotes (L-2418, L-2419...)
CREATE TABLE config (
  clave VARCHAR(50) NOT NULL,
  valor INT NOT NULL,
  PRIMARY KEY (clave) 
) ENGINE=InnoDB;
INSERT INTO config VALUES ('lot_seq', 2417);

-- ------------------------------------------------------------
CREATE TABLE proveedor (
  idProveedor INT NOT NULL AUTO_INCREMENT,
  nombre      VARCHAR(100) NOT NULL,
  telefono    VARCHAR(20),
  activo      TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (idProveedor),
  UNIQUE KEY uq_proveedor_nombre (nombre)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- usuarios: ahora con email (login) y rol restringido
-- ------------------------------------------------------------
CREATE TABLE usuarios (
  id_usuario INT NOT NULL AUTO_INCREMENT,
  nombre     VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL,
password VARCHAR(255) NOT NULL,
rol ENUM('Dueño','Empleado') NOT NULL,
  telefono   VARCHAR(20),
  creado     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_usuario),
  UNIQUE KEY uq_usuarios_email (email)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- tipo_fruta = el CATÁLOGO + existencias (lo que muestran las 3 páginas)
-- ------------------------------------------------------------
CREATE TABLE tipo_fruta (
  id_tipo_fruta INT NOT NULL AUTO_INCREMENT,
  nombre        VARCHAR(100) NOT NULL,
  variedad      VARCHAR(100) NOT NULL DEFAULT '',
  numeracion    INT NOT NULL,
  tamano        ENUM('Pequeño','Mediano','Grande') NOT NULL DEFAULT 'Mediano',
  color         VARCHAR(50)  NOT NULL DEFAULT 'Verde',
  color_hex     CHAR(7)      NOT NULL DEFAULT '#84cc16',
  empaque       VARCHAR(50)  NOT NULL DEFAULT 'Caja',
  calibre       VARCHAR(50)  NOT NULL DEFAULT '',
  cantidad      INT NOT NULL DEFAULT 0,      -- cajas en bodega
  capacidad     INT NOT NULL DEFAULT 100,    -- capacidad de bodega (cajas)
  lote_actual   VARCHAR(20)  NOT NULL DEFAULT '—',
  activo        TINYINT(1)   NOT NULL DEFAULT 1,  -- 0 = eliminada del catálogo
  PRIMARY KEY (id_tipo_fruta),
  CONSTRAINT ck_fruta_cantidad CHECK (cantidad >= 0)
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- mercancia = RECEPCIONES (entrada de proveedor) y ALTAS (stock inicial)
-- ------------------------------------------------------------
CREATE TABLE mercancia (
  id_mercancia  INT NOT NULL AUTO_INCREMENT,
  tipo          ENUM('entrada','alta') NOT NULL DEFAULT 'entrada',
  idProveedor   INT NULL,                  -- NULL en las "altas"
  id_tipo_fruta INT NOT NULL,
  id_usuario    INT NULL,
  cantidad      INT NOT NULL,
  costo_total   DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  flete         DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  lote          VARCHAR(20),
  fecha         DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id_mercancia),
  CONSTRAINT fk_merc_proveedor FOREIGN KEY (idProveedor)   REFERENCES proveedor (idProveedor)     ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_merc_fruta     FOREIGN KEY (id_tipo_fruta) REFERENCES tipo_fruta (id_tipo_fruta) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_merc_usuario   FOREIGN KEY (id_usuario)    REFERENCES usuarios (id_usuario)      ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

-- ------------------------------------------------------------
-- venta (nueva): salidas registradas en "Registrar venta"
-- ------------------------------------------------------------
CREATE TABLE venta (
  id_venta      INT NOT NULL AUTO_INCREMENT,
  id_tipo_fruta INT NOT NULL,
  id_usuario    INT NULL,
  cajas         INT NOT NULL,
  monto         DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  fecha         DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id_venta),
  CONSTRAINT fk_venta_fruta   FOREIGN KEY (id_tipo_fruta) REFERENCES tipo_fruta (id_tipo_fruta) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_venta_usuario FOREIGN KEY (id_usuario)    REFERENCES usuarios (id_usuario)      ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB;

-- ============================================================
-- Tablas del diseño original que las páginas aún no usan
-- (se conservan para futuras funciones: mermas, caja, gastos)
-- ============================================================
CREATE TABLE tipo_mercancia (
  id_tipo_mercancia INT NOT NULL AUTO_INCREMENT,
  id_tipo_fruta     INT NOT NULL,
  nombre            VARCHAR(100) NOT NULL,
  descripcion       VARCHAR(255),
  PRIMARY KEY (id_tipo_mercancia),
  CONSTRAINT fk_tipomerc_tipofruta FOREIGN KEY (id_tipo_fruta) REFERENCES tipo_fruta (id_tipo_fruta) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE restos (
  id_restos     INT NOT NULL AUTO_INCREMENT,
  id_tipo_fruta INT NOT NULL,
  nombre_fruta  VARCHAR(100) NOT NULL,
  precio        DECIMAL(10,2) DEFAULT 0.00,
  tamano        VARCHAR(50),
  color         VARCHAR(50),
  cantidad      INT DEFAULT 0,
  PRIMARY KEY (id_restos),
  CONSTRAINT fk_restos_tipofruta FOREIGN KEY (id_tipo_fruta) REFERENCES tipo_fruta (id_tipo_fruta) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE merma (
  id_merma          INT NOT NULL AUTO_INCREMENT,
  id_tipo_mercancia INT NOT NULL,
  cantidad          INT NOT NULL,
  fecha             DATE NOT NULL,
  precio            DECIMAL(10,2) DEFAULT 0.00,
  PRIMARY KEY (id_merma),
  CONSTRAINT fk_merma_tipomerc FOREIGN KEY (id_tipo_mercancia) REFERENCES tipo_mercancia (id_tipo_mercancia) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE otros (
  id_Nombre         INT NOT NULL AUTO_INCREMENT,
  id_tipo_mercancia INT NOT NULL,
  nombre_M          VARCHAR(100) NOT NULL,
  precio_           DECIMAL(10,2) DEFAULT 0.00,
  tamano            VARCHAR(50),
  color             VARCHAR(50),
  cantidad          INT DEFAULT 0,
  PRIMARY KEY (id_Nombre),
  CONSTRAINT fk_otros_tipomerc FOREIGN KEY (id_tipo_mercancia) REFERENCES tipo_mercancia (id_tipo_mercancia) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE corte_caja (
  id_corte_caja INT NOT NULL AUTO_INCREMENT,
  id_usuario    INT NOT NULL,
  fecha         DATE NOT NULL,
  monto_inicial DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  monto_final   DECIMAL(10,2) DEFAULT 0.00,
  observaciones VARCHAR(255),
  PRIMARY KEY (id_corte_caja),
  CONSTRAINT fk_corte_usuario FOREIGN KEY (id_usuario) REFERENCES usuarios (id_usuario) ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE gastos (
  id_gastos     INT NOT NULL AUTO_INCREMENT,
  id_corte_caja INT NOT NULL,
  id_usuario    INT NOT NULL,
  concepto      VARCHAR(150) NOT NULL,
  monto         DECIMAL(10,2) NOT NULL,
  fecha         DATE NOT NULL,
  observaciones VARCHAR(255),
  PRIMARY KEY (id_gastos),
  CONSTRAINT fk_gastos_corte   FOREIGN KEY (id_corte_caja) REFERENCES corte_caja (id_corte_caja) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_gastos_usuario FOREIGN KEY (id_usuario)    REFERENCES usuarios (id_usuario)      ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

-- ============================================================
-- Datos iniciales (los mismos que traían las páginas)
-- ============================================================
INSERT INTO proveedor (nombre) VALUES
  ('Rancho San José'), ('Distribuidora Agrícola del Sur'), ('Frutas Seleccionadas S.A.');

INSERT INTO tipo_fruta (nombre, variedad, numeracion, color, color_hex, empaque, calibre, cantidad, capacidad, lote_actual) VALUES
  ('Limón',   'Persa',     1, 'Verde',    '#84cc16', 'Canasta', '110',  28,  80, 'L-2412'),
  ('Mango',   'Ataúlfo',   2, 'Naranja',  '#f59e0b', 'Caja',    '12',   84, 120, 'L-2414'),
  ('Manzana', 'Golden',    3, 'Amarillo', '#facc15', 'Caja',    '100',  46, 120, 'L-2411'),
  ('Naranja', 'Valencia',  4, 'Naranja',  '#f59e0b', 'Bulto',   '88',   65, 100, 'L-2409'),
  ('Plátano', 'Cavendish', 5, 'Amarillo', '#facc15', 'Caja',    '18',  124, 160, 'L-2408'),
  ('Piña',    'Golden',    6, 'Amarillo', '#facc15', 'Caja',    '8',    42,  70, 'L-2410'),
  ('Uva',     'Red Globe', 7, 'Morado',   '#a78bfa', 'Caja',    '10',    9,  60, 'L-2416'),
  ('Sandía',  'Crimson',   8, 'Rojo',     '#ef4444', 'Bulto',   '5',     0,  50, 'L-2404');
