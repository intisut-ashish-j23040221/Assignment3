# Assignment requirements and backend handoff status

This checklist maps the supplied official description and 45-point rubric to verified backend work.
It is an evidence checklist, not a promised mark. Only the tutor can award marks. Backend completion
does not mean the whole website, report or demonstration is complete.

| Requirement / rubric item | Status | Evidence and remaining work |
| --- | --- | --- |
| FastAPI server using Uvicorn; code execution (2 points) | Backend verified | Real Uvicorn tests and fresh-package startup; full-site execution still needs team verification |
| At least two appropriate HTTP methods; backend API design (4) | Backend verified | Six GET routes and three POST contracts; historical inference and user-entered AQI scenario guidance are distinct and explicitly described |
| JSON user input and predictions; AI model integration (3) | Backend functional; full-site acceptance pending | Real A2 AQI inference feeds separate profile-aware AirNow rules; no claim that the rules or A2 clusters are clinically validated ML advice |
| Input validation and error handling (3) | Backend verified; frontend pending | Strict Pydantic fields, safe errors, boundary/failure/privacy tests; React must display errors correctly |
| Frontend/backend communication (4) | Frontend wired; full-site acceptance pending | API client connects React pages to the historical and scenario-advisory routes; verify the complete experience in the demonstration |
| Real-time updates and responsiveness (4) | Partial | On-demand AQI requests and concurrent HTTP tests work; dynamic React/chart updates and device behavior still need demonstration |
| Clean source structure (2) and useful comments (1) | Backend reviewed | Routers, schemas, services and provider separated; comments explain important data/privacy/model decisions |
| Report architecture and implementation (2) | Supporting material ready | Architecture guide explains startup, request flow, model features and errors; team must produce its own report and diagrams |
| API endpoint documentation (2) | Backend material ready | All nine routes documented with parameters, JSON examples and errors; at least four must appear in the report |
| Setup README and packaged model | Backend verified | Windows instructions, base/dev/model locks, actual CSV and regressor; fresh environment requires no A2 ZIP at runtime |
| Four interactive charts for HD; chart diversity/interactivity/clarity/performance | Pending frontend work | API supports historical filters and summaries; current prototype imports Recharts, so required D3 charts are not established; labels/browser performance need frontend verification |
| At least three advanced functionalities based on model outcomes for HD | Not established | This audit adds profile-aware rules but does not establish three completed advanced functionalities; the team must demonstrate the complete set |
| UI (3) and UX (3) | Outside backend verification | Boon Pin/Ashish must demonstrate responsive layouts, loading/error states and accessible interaction |
| Formatting/references (1), report and other deliverables | Pending team submission | Cover details, Harvard references, report page limit, meeting minutes, contribution form and video are not delivered by this backend audit |

The brief mentions three chart types in its core requirements but four interactive charts for HD.
Use the stricter four-chart target for HD planning. Its reference wording mentions both Harvard and
APA; the deliverable instructions and rubric specify Harvard. The team should follow those and ask
the tutor if a different style is required for adapted figures. This is a documentation observation,
not a change to backend behavior.

## Demonstration acceptance

Show actual requests and results: locations, metadata, a historical chart request, an AQI prediction,
invalid input, rule-based guidance, missing-model errors and recovery after correcting a request.
Show the returned historical dates and units. Do not label repeated historical requests as a live data feed or future forecast.

The full video must cover all website interactions and desktop/tablet/mobile behavior, include all
members and stay within 15 minutes. The team must keep the video accessible for grading, meet the
report limit and submit the required source ZIP, README, meeting minutes and contribution form.
Those are team acceptance items, not claims made by passing backend tests.

## Remaining ownership

- **Issac:** review and explain FastAPI source, contracts, setup and tests; independently verify this handoff.
- **Boon Pin:** wire React/D3 to returned fields, supported states/dates, actual units and capability flags.
- **Cheng Wei:** review model interpretation and the separate guidance boundary; reconcile the saved
  AQI notebook metrics with reproduced evaluation. Original exposure clusters remain unused.
- **Ashish:** verify the connected application, dependency/setup instructions, final packaging and demonstration.

The assignment permits AI support for learning, ideas and debugging but requires students to understand,
write and explain core logic and acknowledge AI use. This handoff does not replace that responsibility
or establish that generated material is student-authored. Review the work and record assistance accurately.
