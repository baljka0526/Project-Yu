# Figma visual specification

Implement the current Figma mobile frames at 393 px as the source of truth. Keep the existing frame order, copy, controls, spacing, and card structure; do not introduce new visible sections or actions.

## Shared appearance

- Background: `#f7fafc`; text: `#1b2732`; primary accent: `#ed6e4a`; secondary fields: `#eaebec`.
- Typography: Onest, including Mongolian Cyrillic.
- Use the light repeating wave artwork in the shared header and homepage hero.
- Keep the 393 px frame centered at wider browser widths.

## Screens

- **Homepage:** wave hero, “Шинэ шүүмж бичих”, “ОРОЙ ЮУ ИДЭХ ҮҮ?”, “Юу ч яахав”, search prompt, “Жоохон харах уу?”, recommendation heading, the two Figma filters, then full-width dish cards.
- **Search filters:** breadcrumb, query field, the three Figma budget choices, four walking-distance choices, and “Хайх”.
- **Results:** query field, the two Figma filters, and dish cards.
- **Dish detail:** shared header, restaurant and dish title, square photo with quote and pagination dots, rating reaction tags, location panel, reaction counts, and review/reply list.
- **Write a review:** editable dish, restaurant and location fields; tag prompt; comment box with image upload and character count; “Шүүмж нийтлэх” and “Болих”.
- **Tag modal and success modal:** follow the corresponding Figma frames and use only their visible labels and controls.

## Dish cards

Each card uses restaurant/dish name, price, square photo with a quote overlay, distance/address, vote counts, comment count, and share count. Use substitute photos because original Figma assets were not downloaded.
