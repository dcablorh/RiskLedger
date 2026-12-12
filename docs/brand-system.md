# Range Almanac design system

The working product name is **Range Almanac**; no trademark clearance is claimed.
The public repository slug, published URL and existing hackathon submission are
unchanged. The mark intersects two position-range brackets with a page baseline.
The wash artwork is an original decorative illustration, never a chart.

| Token | Role |
| --- | --- |
| Paper `#ffffff` / ink `#010110` | Main canvas, copy, logo, black primary actions |
| Line `#dfdfe5` / field `#b7b7c1` | Hairlines, card edges, form boundaries |
| Iris `#635bff` / tint `#f1f0ff` | Chart strokes, selected rows, keyboard focus, source information |
| Neutral wash `#f8f8fa` | Quiet controls and metric grouping |
| Alert `#833829` on `#fff7f4` | Error state only, with a label and retry |
| Georgia/Cambria serif | Editorial, regular-weight headings and wordmark |
| Inter/system sans / system mono | Interface labels / numerical values and sources |
| 8px / pill | Panels and cards / primary calls to action; all key controls at least 44px tall |

The desktop introduction gives way to the actual research instrument. On a
phone the introduction, provenance, controls and compact cards stack. The pool
table alone scrolls horizontally so row and column relationships survive.
Movement is limited to pending feedback and a short surface arrival and disabled
under reduced-motion preference.

## Interpretation and states

- Entry: no numbers are shown until the user loads a source. The live option is
  initially selected, but a network request does not happen on open.
- Pending: previous results are removed; the chosen source is announced.
- Ready: show the returned mode, date window, pool assumptions and sources.
- Empty/unavailable: explain why there is no snapshot or estimate without
  replacing missing values. Expose retry; switching to examples is explicit.
- Export: Range Almanac headings and file name, original calculation assumptions,
  source mode, endpoints and timestamps, no signature or transaction.
