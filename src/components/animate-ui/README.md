# Animate UI

The Fade primitive is adapted from the official Animate UI source:
https://github.com/imskyleen/animate-ui/blob/main/packages/react/src/primitives/effects/fade/index.tsx

Only the effect needed by the registration page is included. It uses the project's
existing Framer Motion 12 dependency instead of installing a second Motion runtime.
Viewport triggers, slots and the global tempo provider are omitted; the local
transition uses 220 ms and respects the user's reduced motion preference.

The registration form controls the animation without changing its React key, so
typing, background settings refreshes and camera returns preserve the same inputs.
The primitive is imported only by the lazy registration form.

The upstream license is preserved in LICENSE.md.
