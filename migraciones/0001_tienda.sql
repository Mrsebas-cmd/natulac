CREATE TABLE IF NOT EXISTS tandas (
  fecha TEXT NOT NULL, sabor TEXT NOT NULL, cantidad INTEGER NOT NULL CHECK (cantidad >= 0),
  PRIMARY KEY (fecha, sabor)
);
CREATE TABLE IF NOT EXISTS pedidos (
  id TEXT PRIMARY KEY, clave TEXT NOT NULL UNIQUE, firma TEXT NOT NULL,
  contacto TEXT NOT NULL, fecha TEXT NOT NULL,
  productos TEXT NOT NULL, total INTEGER NOT NULL, creado TEXT NOT NULL, entregado TEXT
);
CREATE INDEX IF NOT EXISTS pedidos_por_fecha ON pedidos (fecha, creado);
CREATE TABLE IF NOT EXISTS ventas (
  pedido TEXT NOT NULL REFERENCES pedidos(id), fecha TEXT NOT NULL,
  sabor TEXT NOT NULL, cantidad INTEGER NOT NULL, PRIMARY KEY (pedido, sabor)
);
CREATE INDEX IF NOT EXISTS ventas_por_tanda ON ventas (fecha, sabor);
CREATE TABLE IF NOT EXISTS despachos (
  pedido TEXT PRIMARY KEY REFERENCES pedidos(id), salido TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS seguimientos (
  pedido TEXT PRIMARY KEY REFERENCES pedidos(id), token TEXT NOT NULL UNIQUE,
  estrellas INTEGER CHECK (estrellas BETWEEN 1 AND 5),
  comentario TEXT NOT NULL DEFAULT '', respondido TEXT
);
CREATE TABLE IF NOT EXISTS avisos_telegram (
  pedido TEXT NOT NULL REFERENCES pedidos(id), destinatario TEXT NOT NULL, chat TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'enviando', 'enviado', 'fallido', 'incierto')),
  intentos INTEGER NOT NULL DEFAULT 0, actualizado INTEGER NOT NULL,
  PRIMARY KEY (pedido, destinatario)
);
CREATE INDEX IF NOT EXISTS avisos_por_estado ON avisos_telegram (estado, actualizado);
CREATE TABLE IF NOT EXISTS sesiones_admin (
  huella TEXT PRIMARY KEY, usuario TEXT NOT NULL, version TEXT NOT NULL, vence INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sesiones_por_vencimiento ON sesiones_admin (vence);
