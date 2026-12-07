# Contract Review: type the party you represent (2026-12-07)

- **Purpose:** contracts name parties in many ways (Disclosing Party, Licensee, Franchisee, Lessor). The 7 preset sides (Client, Vendor, Employer, Employee, Landlord, Tenant, Company) don't fit every contract (owner request).
- **Architecture:** Step 2 keeps the presets and adds "Or type the party as the contract names it" (max 60). Picking a preset clears the typed name; typing clears the preset. API `PERSPECTIVE` (review.routes.ts) = preset or typed name. `contract_reviews.perspective` is already free text: no migration. The name goes into the model prompt ("on behalf of the <party>").
- **Impact map:** review.routes.ts (validation), types/review.types.ts + hooks/useReview.ts (ReviewPerspective = string), ContractReviewView (input, error), ReviewQueueView + prior-reviews list (show the text as is), chambers/ai.css (.ai-field-error, black and white).
- **Edge cases:** the name reaches the model, so only letters (any script, incl. Tamil combining marks), numbers, spaces and . , & ' ( ) / -; must start with a letter or digit; 2-60 chars; trimmed. Newlines, braces, angle brackets rejected (API 400 + inline message; Analyze hidden while invalid).
- **Acceptance:** typed party saved and shown as "<party> perspective"; prompt reviews for that party; invalid names refused by web and API with the same rule.
