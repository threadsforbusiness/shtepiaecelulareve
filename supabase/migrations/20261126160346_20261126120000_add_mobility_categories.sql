/*
# Add mobility product categories

1. New Tables
- None.

2. New Columns
- None.

3. Modified Tables
- `store_categories` — adds the shared catalog categories `Bicikleta`, `Skutera`, and `Motor Elektrik` when they do not already exist.
- Each category receives a category page link and a sort position after the existing categories.

4. Security
- No security changes. The existing public/shared RLS policies and grants on `store_categories` remain unchanged.

5. Important Notes
- The inserts are guarded by category name so the migration is safe to run on a database where one or more categories already exist.
- The categories are immediately available to the homepage and the product form because both read from `store_categories`.
*/

INSERT INTO store_categories (name, description, image, href, featured, sort_order)
SELECT 'Bicikleta', 'Lëvizje e lirë për çdo ditë.', '', '/category/Bicikleta', false, 6
WHERE NOT EXISTS (SELECT 1 FROM store_categories WHERE name = 'Bicikleta');

INSERT INTO store_categories (name, description, image, href, featured, sort_order)
SELECT 'Skutera', 'Zgjidhje praktike për lëvizjen në qytet.', '', '/category/Skutera', false, 7
WHERE NOT EXISTS (SELECT 1 FROM store_categories WHERE name = 'Skutera');

INSERT INTO store_categories (name, description, image, href, featured, sort_order)
SELECT 'Motor Elektrik', 'Teknologji moderne për udhëtime më të pastra.', '', '/category/Motor Elektrik', false, 8
WHERE NOT EXISTS (SELECT 1 FROM store_categories WHERE name = 'Motor Elektrik');