# Design system

## Identity

The iOS AccentColor catalog confirms sRGB #2B5CD1 and dark #7AA2FF. The mark follows the shared SwiftUI Orbit. In a 100-unit square its ring has radius 33, stroke 10, flat ends and a 34° gap centred at −45°. A 12.4-unit blue dot completes the ring. See components/brand.tsx and app/icon.svg. The lowercase wordmark uses the system semibold face. The transparent, engraved rosette references the membership card. Its 96 rotated elliptical strokes are decorative and hidden from assistive technology.

## Composition

Three directions were considered for the same first impression.

1. Orbit over a blue glow with “Life, well connected.” This is closest to the iOS welcome, but explains little about applying.
2. Left-aligned statement with a membership card on the right. It suggests that a card is already available and competes with the invitation on small screens.
3. **Selected** — a centred wordmark, engraved Orbit, “Good company opens doors.” and one action. The italic second phrase gives the mobile headline a natural line break. The card engraving carries over without displaying credentials.

The landing page introduces the idea, the next page explains the commitment and each following screen asks for one decision. Preview labels are intentional. The public site makes no promises about bookings, admission or timing.

## Tokens and layout

- Canvas #09090B, landing #06070B, surface #19191C, ink #FAFAFA, body #ACACB3, secondary #94949E, errors #FF9E8C. Use blue for selection, focus and brand light.
- Use Apple system sans, Segoe UI or Arial for interaction. Use ui-serif, New York, Georgia or Times for editorial moments. Form titles 31–41 px, body 17 px, text inputs 18 px, secondary labels 14–15 px.
- Use 22 px minimum phone gutters and a 580 px maximum application column. Controls have 16 px corners, grouped lists 20 px, navigation buttons 50 px diameter. Keep interactive targets at least 44 px. Avoid fixed content heights.
- The landing uses the small viewport height. Questions use dynamic height, safe-area padding, a sticky action with a fade and a non-sticky action on short screens. Long content scrolls normally. Native fields expose email, telephone, name and locality autofill.
- Draw the ring once and settle the point. Transitions never block the primary action. Disable animation under reduced motion. Keep focus on the new question, provide explicit error text and use real checkboxes and radio buttons.

Compare [desktop](screenshots/chrome-home.png), [phone](screenshots/iphone-home.png), [introduction](screenshots/iphone-intro.png), [selection](screenshots/iphone-question.png), [review](screenshots/iphone-review.png) and [receipt](screenshots/iphone-received.png). These are test renders.
