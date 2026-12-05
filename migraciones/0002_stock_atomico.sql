-- El pedido y su reserva se guardan o revierten juntos. D1 aplica la misma regla que SQLite local.
CREATE TRIGGER IF NOT EXISTS ventas_validar_stock
BEFORE INSERT ON ventas
WHEN NEW.cantidad <= 0 OR NEW.cantidad > (
  COALESCE((SELECT cantidad FROM tandas WHERE fecha = NEW.fecha AND sabor = NEW.sabor), 0)
  - COALESCE((SELECT SUM(cantidad) FROM ventas WHERE fecha = NEW.fecha AND sabor = NEW.sabor), 0)
)
BEGIN
  SELECT RAISE(ABORT, 'STOCK_INSUFICIENTE');
END;

CREATE TRIGGER IF NOT EXISTS pedidos_reservar_stock
AFTER INSERT ON pedidos
BEGIN
  INSERT INTO ventas (pedido, fecha, sabor, cantidad)
    SELECT NEW.id, NEW.fecha, json_extract(value, '$.id'), json_extract(value, '$.cantidad')
    FROM json_each(NEW.productos);
END;

-- El panel puede cambiar la producción, siempre que cubra las reservas ya confirmadas.
CREATE TRIGGER IF NOT EXISTS tandas_validar_produccion
BEFORE UPDATE OF cantidad ON tandas
WHEN NEW.cantidad < COALESCE((SELECT SUM(cantidad) FROM ventas WHERE fecha = NEW.fecha AND sabor = NEW.sabor), 0)
BEGIN
  SELECT RAISE(ABORT, 'TANDA_INFERIOR_A_VENTAS');
END;
