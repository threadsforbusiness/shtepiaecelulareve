# Project memory

## Product intent & audience

- E-commerce / product management web app built with Vite + React.
- UI language: Albanian.
- Products span multiple domains: electronics (Apple, Samsung, Xiaomi) and electric mobility (bicycles, scooters, electric motors).

## Brand personality & voice

- Functional, clear, task-oriented admin tone.
- Albanian-language UI and notifications; concise confirmations after data changes.

## Visual design & UX direction

- Product form includes separate dynamic dropdown fields for "Brand" and "Kategoria".
- Categories and brands are rendered as selectable options; categories also appear on homepage.
- Important to keep Brand (manufacturers) and Kategoria (product types) visually and logically separated to avoid filter confusion.

## Decisions, constraints & rationale

- "Brand" field is reserved exclusively for real brand names (Apple, Samsung, Xiaomi, etc.) — not product types.
- "Kategoria" field is reserved for product types (Bicikleta, Skutera, Motor Elektrik, etc.).
- Rationale: correct filtering depends on this separation; mixing categories into brands breaks product filters.
- Categories added to database as persisted entries and as initial form options: Bicikleta, Skutera, Motor Elektrik.
- Category list is dynamic; new categories must be added to base data to appear reliably in forms and homepage.

## Open questions & assumptions

- Backend/database technology not yet identified — assumes a persistent store accessible from the React app.
- Unknown whether brands are also managed dynamically or hardcoded.
- Unknown whether subcategories or multi-category assignment are needed.
- No `.bolt/prompt` exists yet; no global instructions to reference.