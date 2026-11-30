# Project memory

## Product intent & audience

- E-commerce / product catalog app with cart, checkout, order management.
- Brands include **Honda** and **Ouxi** (distinct entries).
- User communicates in **Albanian**; UI labels and routes use Albanian.
- Built with **Vite + React** and **Supabase** backend (Edge Functions, auth).

## Brand personality & voice

- Direct, helpful, concise Albanian responses.
- Confirms changes explicitly (what was added/changed, unchanged items).

## Visual design & UX direction

- Product cards have "Shto në shportë" (Add to cart) button alongside WhatsApp.
- Header shows dynamic cart counter via `CartProvider`.
- Admin page uses tabs: "Porositë" and "Dërgesa dhe pagesa".
- Account page shows user's order list with expandable details.
- Cart syncs local + server for logged-in users.
- WhatsApp buttons remain untouched/integrated alongside cart flow.

## Decisions, constraints & rationale

- Prices recalculated server-side in `create-order` Edge Function (never trust client).
- `SITE_URL` centralized in `src/lib/site.ts` for absolute URLs (e.g. WhatsApp links).
- Common `Address` type lives in `src/lib/types.ts` (not local-only).
- New brands appended without altering existing categories/options.
- Typecheck and build must pass after changes ("kontrollua me sukses").

## Open questions & assumptions

- "Ouxi" likely an electric mobility/vehicle brand; exact casing to confirm.
- Full brand/category list unknown; may be config-driven or hardcoded (unconfirmed).
- Payment processing details beyond shipping settings are unclear.
- Auth provider is assumed Supabase Auth; exact role model for admin access unconfirmed.