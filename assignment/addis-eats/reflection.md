# Reflection

**What problem does a primary key solve?**
It gives every row a unique, non-empty identifier, so I can point to exactly one record even if two customers have the same name.

**Why does menu_items need restaurant_id?**
It records which restaurant sells the dish. The foreign key also stops me from adding a dish for a restaurant that does not exist.

**Why do we need order_items instead of several menu item IDs in one orders row?**
Orders and menu items are many-to-many. order_items gives each dish in an order its own row, with its quantity and price, and the database can check every ID. A list in one column would be hard to check, search and total.

**What is the difference between INNER JOIN and LEFT JOIN?**
INNER JOIN returns only rows that match in both tables. LEFT JOIN keeps every row from the left table and shows NULL where there is no match.

**What does ROLLBACK do?**
It cancels all changes made since BEGIN, so they are not saved.

**Why might PostgreSQL ignore an index on a very small table?**
The whole table fits in very little space, so reading it directly can be cheaper than reading the index and then the table. The planner picks the plan it estimates is cheapest.

**EXPLAIN result for my index**
With my sample data the planner chose a Seq Scan on orders, even though orders_customer_id_idx exists, because the table has only three rows. On a much larger table, where one customer matches few rows, it would be likely to use the index.
