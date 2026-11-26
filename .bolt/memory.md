# Project memory

## Product intent & audience

- App includes a **Brand** selection field/section with multiple brand options.
- Brands added so far include **Honda** and **Ouxi**, treated as separate/distinct entries.
- Likely a product catalog, vehicle/mobility listing, or similar where brand categorization matters.
- User communicates in **Albanian**; UI labels and assistant replies should remain Albanian where appropriate.

## Brand personality & voice

- Direct, helpful, concise Albanian responses.
- Confirms changes explicitly (what was added, what remained unchanged).

## Visual design & UX direction

- Brand options are presented as a selectable list/field; new brands are appended without altering existing categories or other options.
- Brands are kept as **distinct entries** (not merged or grouped under a single parent).

## Decisions, constraints & rationale

- When adding brands, preserve existing categories and other options unchanged.
- Each brand is a standalone option (Honda and Ouxi added separately, not combined).
- Changes are verified after implementation ("kontrollua me sukses").

## Open questions & assumptions

- Assumed "Ouxi" refers to the electric mobility/vehicle brand; exact spelling/casing to confirm if needed.
- Full list of existing brands and categories is unknown from this turn alone.
- It's unclear whether brands are hardcoded or dynamically loaded (e.g., from an API or config file).