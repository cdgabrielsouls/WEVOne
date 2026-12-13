# WEVOne system diagrams

These diagrams follow the requested figure numbers and describe the WEVOne
community portal. The `.mmd` files are Mermaid source and can be edited in a
Mermaid editor, including the Mermaid importer in diagrams.net. The three
fishbone figures are SVG so their fishbone layouts remain fixed and printable.
Open `index.html` through the local Vite server to view everything on a white
dotted canvas.

The downloadable PNGs are rendered from the full diagram bounds, with a wide
white dotted margin around each image so content is not clipped at the page
edge. `WEVOne-fishbone-diagrams.zip` contains only Figures 3–5.

## Diagrams

1. `conceptual-framework.mmd` — input, process, output and evaluation
2. `sdlc.svg` — six-stage Agile cycle with feature increments, testing, stakeholder feedback, and iteration
3. `fishbone-dues.svg` — potential causes of time-consuming HOA dues collection
4. `fishbone-accounts-map.svg` — potential causes of difficulty locating homes
   and lots
5. `fishbone-concerns.svg` — potential causes of homeowners not receiving
   important notices on time
7. `dfd-level-0.svg` — WEVOne context, external users and configured service
   boundaries
8. `dfd-level-1.svg` — account approval, dues and payments, announcements,
   concerns, maps, and administrative reporting
9. `dfd-level-2.svg` — detailed dues and payment flow, including online
   checkout, staff cash recording, and receipts
10. `use-cases.mmd` — resident, staff and administrator use cases
11. `class-diagram.mmd` — core domain classes and relationships
12. `resident-staff-admin-activity.svg` — account approval, dues and payments,
    announcements, concerns, maps and reports across resident, system and HOA
    staff/admin swimlanes

## Scope notes

- Figure 6 is intentionally not included because it was not requested.
- Each fishbone uses the Manpower, Methods, Machines, Materials, Measurement
  and Environment categories. Causes are potential factors for HOA stakeholder
  validation, not measured or confirmed findings.
- The Prisma schema contains a `WaterReading` model, but there is no active
  water-billing workflow in the current routes or screens. It is intentionally
  excluded from the current-process diagrams.
- Diagrams use the implemented routes and domain model, not seeded demo names,
  balances, or map coordinates. Development-only registration shortcuts are
  excluded. Figure 8 shows proof uploads as optional.
- Level 2 expands Level 1 process 2.0 (association dues and payments). Level 3
  is intentionally omitted.
- The payment API currently accepts PayMongo test keys only and rejects live
  webhook events; without a key, local checkout uses a mock flow. Figure 7
  shows the provider boundary, not a claim that live PayMongo processing is
  configured.
- Email, push, payment and external map-tile services are configuration
  dependent; their appearance in Figure 7 describes integration points.
- These diagrams are derived from the repository, principally `README.md`,
  `server/prisma/schema.prisma`, `server/src/app.ts`, and the route/service
  modules. They do not claim that third-party providers or production hosting
  have been configured.

## View locally

Start Vite with `npm run dev`, then open
`http://127.0.0.1:5173/docs/diagrams/index.html`. The viewer loads Mermaid.js
from its public CDN; the Mermaid source files and SVG fishbones remain
available offline.
