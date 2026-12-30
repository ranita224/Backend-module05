CREATE FUNCTION check_item_restaurant() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM orders o
    JOIN menu_items m ON m.restaurant_id = o.restaurant_id
    WHERE o.order_id = NEW.order_id AND m.menu_item_id = NEW.menu_item_id
  ) THEN
    RAISE EXCEPTION 'Menu item % is not from the restaurant of order %',
      NEW.menu_item_id, NEW.order_id;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER order_items_same_restaurant
BEFORE INSERT OR UPDATE ON order_items
FOR EACH ROW EXECUTE FUNCTION check_item_restaurant();

CREATE FUNCTION block_restaurant_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'restaurant_id cannot be changed';
END $$;

CREATE TRIGGER orders_keep_restaurant
BEFORE UPDATE OF restaurant_id ON orders
FOR EACH ROW WHEN (OLD.restaurant_id <> NEW.restaurant_id)
EXECUTE FUNCTION block_restaurant_change();

CREATE TRIGGER menu_items_keep_restaurant
BEFORE UPDATE OF restaurant_id ON menu_items
FOR EACH ROW WHEN (OLD.restaurant_id <> NEW.restaurant_id)
EXECUTE FUNCTION block_restaurant_change();
