SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public' ORDER BY table_name;

SELECT o.order_id, c.full_name AS customer, r.name AS restaurant,
       m.item_name AS dish, oi.quantity
FROM orders o
JOIN customers c    ON c.customer_id = o.customer_id
JOIN restaurants r  ON r.restaurant_id = o.restaurant_id
JOIN order_items oi ON oi.order_id = o.order_id
JOIN menu_items m   ON m.menu_item_id = oi.menu_item_id
ORDER BY o.order_id, oi.order_item_id;

SELECT c.full_name, o.order_id, o.order_status
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id
ORDER BY c.customer_id;

SELECT c.full_name, COUNT(o.order_id) AS number_of_orders
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id
GROUP BY c.customer_id, c.full_name
ORDER BY c.full_name;

SELECT o.order_id, c.full_name AS customer, r.name AS restaurant,
       m.item_name AS dish, oi.quantity,
       oi.quantity * oi.unit_price_santim AS line_total_santim
FROM orders o
JOIN customers c    ON c.customer_id = o.customer_id
JOIN restaurants r  ON r.restaurant_id = o.restaurant_id
JOIN order_items oi ON oi.order_id = o.order_id
JOIN menu_items m   ON m.menu_item_id = oi.menu_item_id
ORDER BY o.order_id, oi.order_item_id;

SELECT r.name AS restaurant, m.item_name AS dish, m.price_santim
FROM restaurants r
LEFT JOIN menu_items m ON m.restaurant_id = r.restaurant_id
ORDER BY r.restaurant_id, m.menu_item_id;

CREATE INDEX orders_customer_id_idx ON orders(customer_id);

EXPLAIN SELECT * FROM orders WHERE customer_id = 1;

BEGIN;
INSERT INTO orders (customer_id, restaurant_id, order_status)
VALUES (1, 1, 'test_order');
SELECT * FROM orders ORDER BY order_id;

ROLLBACK;

SELECT * FROM orders ORDER BY order_id;
