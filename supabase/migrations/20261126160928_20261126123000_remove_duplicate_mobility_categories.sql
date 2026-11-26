/*
# Remove duplicate mobility categories

1. New Tables
- None.

2. New Columns
- None.

3. Modified Tables
- `store_categories` — removes only the standalone categories `Bicikleta`, `Skutera`, and `Motor Elektrik`.

4. Security
- No security changes. Existing RLS policies and grants remain unchanged.

5. Important Notes
- The combined category `Bicikleta / Skutera / Motorr Elektrik` is not changed and remains available with its existing image, link, and ordering.
- No products currently use the three standalone category names, so this cleanup does not orphan product records.
*/

DELETE FROM store_categories
WHERE name IN ('Bicikleta', 'Skutera', 'Motor Elektrik');