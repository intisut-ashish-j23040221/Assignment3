AUDIT: Nielsen's 10 Usability Heuristics + Laws of UX
Source 1: Nielsen's 10 Usability Heuristics (nngroup.com)
① Visibility of System Status "The design should always keep users informed about what is going on, through appropriate feedback within reasonable time."

Issues found:

No active state on mobile nav: On desktop, the active tab is highlighted (e.g., dark background on "Current Air Quality"). On mobile, the hamburger menu list shows numbered items but no highlighted/active state to tell users which page they're currently on (e.g., in 
).
AQI value lacks color coding: The AQI number (87 = Moderate, 118 = Unhealthy) uses a plain text label badge but no color indicator (green/yellow/orange/red) to visually communicate severity at a glance. This is a domain convention users expect.
"[Chart Placeholder]" text visible: On multiple pages, the chart area shows literal placeholder text — if this is the intended prototype state, it breaks system status because users can't tell if data is loading or missing.
② Match Between System and the Real World "The design should speak the users' language. Use words, phrases, and concepts familiar to the user."

Issues found:

"API" acronym used in labels: On the Historical page, labels say "AVERAGE API", "HIGHEST API". The correct term for air quality is AQI (Air Quality Index), not API. "API" means "Application Programming Interface" to most users. (Note: In Malaysia, the term is actually "API" — Indeks Pencemaran Udara. If this is intentional for a Malaysian audience, this may be correct. Please confirm.)
Breadcrumb inconsistency: The Home page breadcrumb reads "Home / Current Air Quality" but the page title is "Current Air Quality" — this is acceptable, but on the Forecast page it says "HOME / TOMORROW'S FORECAST" in all-caps breadcrumb vs. title case in the heading, creating inconsistency.
③ User Control and Freedom "Users often perform actions by mistake. They need a clearly marked 'emergency exit' to leave the unwanted action."

Issues found:

Health Profile form — no confirmation before "Reset to Default": The "Reset to Default" button sits right next to "Save Profile & View My Advisory" with no undo or confirmation dialog implied. Users could accidentally reset their health data.
No back/home button on mobile: Mobile pages rely solely on the hamburger menu for navigation. There's no persistent back arrow or home shortcut for quick escape.
④ Consistency and Standards "Users should not have to wonder whether different words, situations, or actions mean the same thing."

Issues found:

Two identical "My Advisory" desktop frames (
 and 
) appear to be duplicates. Please confirm if one represents a different state.
Button style inconsistency: "Update" button on the Home page is a dark outlined/filled button; "Apply Filters" on Historical is a dark filled button; "Save Profile & View My Advisory" is a wide dark filled button; "Reset to Default" is an outlined button; "Edit Health Profile" is an outlined button. The primary/secondary hierarchy is not consistently applied.
Label casing inconsistency: Section headers use different casing — "CURRENT API VALUE" (all caps), "Health Risk Summary" (title case), "POLLUTANT BREAKDOWN" (all caps), "Quick Recommendation" (title case). This should follow one system.
Spelling error: The desktop frame is named "Forecast Tommorow" (double 'm') — should be "Tomorrow".
CTA text inconsistency: Home page says "View My Personalised Advisory →" while Forecast page says "View My Advisory →" — different labels for likely the same destination.
⑤ Error Prevention "Good error messages are important, but the best designs carefully prevent problems from occurring in the first place."

Issues found:

Age field has no input constraints visible: The Age field in Health Profile shows "42" as plain text input with no visible validation hint (e.g., acceptable range). A user could enter invalid values.
Date range filters have no validation cues: On Historical, From/To date fields show raw dates but no format hint or calendar picker indicator.
⑥ Recognition Rather Than Recall "Minimize the user's memory load by making elements, actions, and options visible."

Issues found:

AQI scale not shown: Users need to recall what AQI numbers mean (what range is "Moderate" vs. "Unhealthy"). A color-coded scale/legend beside the AQI value would aid recognition.
Pollutant values lack context: Values like "PM2.5: 24 μg/m³" are shown without reference to what's safe vs. dangerous — users must recall thresholds from memory.
⑦ Flexibility and Efficiency of Use "Shortcuts — hidden from novice users — can speed up the interaction for the expert user."

Issues found:

No quick-access location switch: Users must go through "Select Location → dropdown → Update" every time. A recently-used or favorite location shortcut could help repeat users.
Mobile: No swipe between pages indicated — purely menu-driven navigation with no gesture shortcuts.
⑧ Aesthetic and Minimalist Design "Interfaces should not contain information that is irrelevant or rarely needed."

Issues found:

"University project prototype only" footer appears on every page — this adds visual noise. If it must stay, it should be minimal.
"PROTO" badge in mobile header is visible UI chrome that may confuse end users reviewing the prototype.
⑨ Help Users Recognize, Diagnose, and Recover from Errors "Error messages should be expressed in plain language, precisely indicate the problem, and constructively suggest a solution."

Issues found:

No error states shown: None of the pages show what happens when data fails to load, location is unavailable, or the health profile is incomplete. (This may be a prototype scope decision — please confirm.)
⑩ Help and Documentation "It's best if the system can be used without documentation, but it may be necessary to provide help."

Issues found:

"Guide" link exists in the desktop header but is very small and easy to miss. Good that it's present.
"Guide / Introduction" link exists on mobile menu — good.
No tooltips or info icons on technical terms like PM2.5, PM10, O3, NO2, CO to help users understand pollutant meanings.
Source 2: Laws of UX (lawsofux.com)
⑪ Fitts's Law "The time to acquire a target is a function of the distance to and size of the target."

"Reset to Default" button is the same size as the primary action — for a destructive action, it should be smaller or further away from the primary CTA.
Mobile "Update" button is full-width which is good for touch targets ✓
Desktop "Update" button is quite small relative to its importance.
⑫ Hick's Law "The time it takes to make a decision increases with the number and complexity of choices."

Navigation has 5 items — manageable and within the recommended range ✓
Health Profile has only 4 fields — appropriately simple ✓
⑬ Jakob's Law "Users spend most of their time on other sites. This means they prefer your site to work the same way as all the other sites they already know."

Navigation tabs at the top follow standard web conventions ✓
Hamburger menu on mobile follows standard mobile patterns ✓
Missing: no search bar — most dashboard/data apps include search. Consider whether users would expect one.
⑭ Miller's Law "The average person can only keep 7 (±2) items in their working memory."

Recommendations list has 4 items — within capacity ✓
Pollutant breakdown shows 5 values — within capacity ✓
Navigation has 5 items — within capacity ✓
⑮ Law of Common Region (Gestalt) "Elements tend to be perceived into groups if they are sharing an area with a clearly defined boundary."

Cards/sections are well-bordered with visible containers ✓
BUT: On the Home page, the AQI value card and Health Risk Summary card are inside the same container but serve different purposes — consider whether they should be visually separated more clearly.
⑯ Von Restorff Effect (Isolation Effect) "When multiple similar objects are present, the one that differs from the rest is most likely to be remembered."

The AQI value (87, 118) does stand out with large typography ✓
"HIGH RISK" on the Advisory page uses bold large text — good isolation ✓
BUT: The "Unhealthy" badge does not use warning colors (red/orange) — it's currently a dark neutral badge that doesn't visually "pop" as a warning.
⑰ Law of Proximity (Gestalt) "Objects that are near each other tend to be grouped together."

Historical page stats cards (Average, Highest, Change) are well-grouped ✓
Mobile layout stacks elements with consistent spacing ✓