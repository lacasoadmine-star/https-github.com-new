# Player return navigation

Browser Back closes the existing menu and returns from native pages to the lobby. Forward restores the selected native page. An explicit Play stores public catalogue filters, search, loaded cards and scroll position for the return to the same lobby. Native buttons, credentials, provider launches, results, timing and wallet handlers retain their existing behavior. No construction message or second dashboard is added.

Validation: three transport checks and sixteen real Chromium checks at 360, 390, 430 and 1280 pixels. Native menu/page tests use the retained compiled frontend and isolated read-only API fixtures. Catalogue return tests cover filters, search, loaded cards and scroll. No production wager or money movement was used for testing.
