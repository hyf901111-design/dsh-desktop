# EWork Odyssey

English · [简体中文](README.zh.md) · [Work home](#work-home) · [Application modes](#application-modes) · [Explore and personalization](#explore-and-personalization) · [Installation and updates](#installation-and-updates)

## Product design and architecture

EWork Odyssey is an AI work operating system for financial institutions. Research, browsing, spreadsheets, notes, presentations, images, and chat share one desktop workspace. People work directly with sources and deliverables. Agents can read, analyze, or edit those same objects within the permissions the user grants. People can check a source, review a change, and decide what to deliver in the original application.

### Context is all you need

Context includes the task, its sources, working assumptions, conversations, and previous deliverables. It also includes the object currently open, the selection, and the actions the user has authorized. Odyssey keeps material available through workspaces, sessions, and the Knowledge Base. A session can reference the same material when you switch apps and restore the application mode and progress when you reopen it.

Each application makes its current object and available operations accessible to the agent. The browser can provide a web source. A selected range can narrow a spreadsheet analysis, and a passage or slide object can set the scope of an edit. The result stays editable in the corresponding application so it can be reviewed, revised, or passed to a colleague.

### How the system fits together

| Part | Role in the workspace |
| --- | --- |
| Desktop workspace | Projects, sessions, the Work pane, and the Knowledge Base organize sources, references, task progress, and deliverables. |
| Agent execution | The client integrates DeepSeek Harness. Users choose a model and tool permissions. Agents run tasks in the session and use the actions exposed by the active application. |
| Application modes | The browser and editors handle everyday work. Research boards bring financial data, market quotes, disclosures, and analytical components together around selected securities. |
| Collaboration and extensions | Chat connects people, personal agents, and deliverables. Plugins, MCP, and skills provide reusable capabilities. App Factory turns a specific requirement into a working application. |

## Work home

Start a task from Work home, or reopen a project, session, or board from the sidebar.

1. Choose a local or project workspace, add files, or reference material from the Knowledge Base.
2. Select a model and tool permissions, then give the task by text or voice. You can open the relevant app whenever you need to work directly on an object.
3. Review progress and deliverables in the Work pane. Download a file, continue editing in its app, or return to the source material. Reopening a session restores its application mode and side tab.

With Seedance access, you can generate video from a reference image and export an MP4.

![Dark Work home with a populated project sidebar](https://github.com/user-attachments/assets/93042017-84e9-4386-9261-433283960293)

*Reopen a project session from Work home to continue existing work.*

![Work session with an attached PDF, presentation skill, completed tasks, and an editable PPTX preview](https://github.com/user-attachments/assets/b141937b-f303-4af1-9aa2-5df965737b08)

*A work session references a PDF and a presentation skill and previews the editable PPTX deliverable.*

## Application modes

| Task | Where to work |
| --- | --- |
| Collect and verify sources | [Browser](#browser-mode), [Knowledge Base](#knowledge-base-mode) |
| Build a board or analyze data | [Research boards](#research-board-mode), [Spreadsheets](#spreadsheet-mode) |
| Write, present, and prepare graphics | [Notes](#notes-mode), [Presentations](#presentation-mode), [Images](#image-mode) |
| Collaborate and schedule work | [Chat](#chat-mode), [Scheduled tasks](#scheduled-tasks-mode) |
| Connect tools and extend workflows | [Plugins, MCP, and skills](#plugins-mcp-and-skills-mode), [Create new app](#app-creation-mode) |

### Chat Mode

Start a direct or group conversation from the directory, or add a cross-organization contact by user ID. Quote, forward, and react to messages, and share attachments, screenshots, or recordings. The side assistant can summarize discussions, extract tasks, and draft replies. Personal agents have configurable names, avatars, roles, models, and knowledge bases, with separate memory. Invite them to groups to accept tasks, return files, or send reminders with an agent label.

![Contacts, personal agents, and group collaboration](https://github.com/user-attachments/assets/34c34fed-7eb1-420d-94c3-a8f5ac6bb429)

*People and agents review research materials and share files in the same group conversation.*

![Create Agent settings with an avatar, name, model, knowledge base, and role](https://github.com/user-attachments/assets/9d64b16c-938a-4fad-9826-517db2b75b45)

*The agent setup screen configures a model, knowledge base, and role for reviewing company disclosures.*

### Research Board Mode

Put indices, watchlists, quotes, news, and disclosures on one canvas. Linked components follow the security you select and keep sources and disclosure dates accessible. Build a board from the component library or describe the task so the agent can plan the scope, tabs, and data definitions before generating components. Share boards with colleagues and switch their appearance between dark, light, Bloomberg-style, and E Fund themes. You can also request the E Fund theme when generating a board.

![Research board welcome screen beside a populated Knowledge Base](https://github.com/user-attachments/assets/af7ff2fc-cc61-44eb-b5d3-d614febced6d)

*Start a research board with reports, disclosures, and datasets available in the Knowledge Base.*

![Market indices, a watchlist, and linked quotes](https://github.com/user-attachments/assets/d3471c36-b051-4f20-963d-34f8c25724f7)

*The market board links indices, a watchlist, and quotes to the selected security.*

![Research canvas with the planning card, the Work pane showing requirements and the left sidebar collapsed](https://github.com/user-attachments/assets/f6e99c35-5f0d-4af8-969b-ed9efd8e3adc)

*The planning card lays out the tabs for a beverage-sector workbench.*

![The research canvas just as the component generation cards appear, with the left sidebar collapsed](https://github.com/user-attachments/assets/d21bf89f-934b-4809-a916-9718a816c42f)

*The first five cards begin generating across the canvas, with progress in the Work pane.*

![Company filings, metrics, and news in a multi-tab research workbench](https://github.com/user-attachments/assets/9219b5a2-1176-4c90-89a6-a3265a3729c3)

*The completed workbench connects company filings, financial metrics, and news across its tabs.*

![The research board switching to the E Fund theme](https://github.com/user-attachments/assets/c98f28d8-24f4-4032-8952-8a606f7bf1ff)

*The quotes and performance board switches to the E Fund theme.*

### Browser Mode

The embedded browser supports tabs, bookmarks, history, and downloads. The project conversation and files remain in the side pane while you browse. Locate a passage or disclosure date, ask the agent to read or interact with the page within its permissions, and bring the evidence and its source back to the workspace for review.

![Browser start page with search, bookmarks, and browsing tools](https://github.com/user-attachments/assets/fba3327d-244c-463a-a420-a609e831cb8c)

*A new tab offers search, bookmarks, and frequently used links.*

![Company email sign-in in the embedded browser beside the Work pane](https://github.com/user-attachments/assets/010e7ffd-843b-4840-8f5d-99f57e089286)

*The company email sign-in page opens in the embedded browser beside the Work pane.*

### Spreadsheet Mode

Start a workbook or import Excel or CSV files, then edit sheets, cells, and formulas. Select a range to ask the agent to clean data, write formulas, plot a series, or create an interactive component. Keep calculation inputs and trial results in the workbook. Review changed cells against the original sheet before carrying the figures into a note or presentation.

![Spreadsheet welcome screen with Excel files and other project materials in the Knowledge Base](https://github.com/user-attachments/assets/1058429d-a011-454f-b6dd-610fe8c8ee91)

*Start a blank workbook or drag an Excel or CSV file in from the Knowledge Base.*

![Worksheets, a trend chart, and an interactive cash flow component](https://github.com/user-attachments/assets/f2688d49-3e2c-4ba3-b020-63f35bf27863)

*A cash flow workbook keeps the source sheet, trend chart, and interactive calculation inputs together.*

### Notes Mode

Start a note or import PDF, Word, TXT, or Markdown. Keep evidence, assumptions, charts, and tables together with the analysis. Ask the side assistant to work from the current note or check a selected passage, suggest an edit, or identify questions that still need evidence. Review the proposed changes against the original text before writing a summary or analysis back to the note.

![Notes welcome screen with sample documents in the Knowledge Base](https://github.com/user-attachments/assets/67ae7ab6-5a84-41b9-a97e-012897cf0f48)

*Create a note or import a document with related materials available in the Knowledge Base.*

![Research note, inline chart, and revision history with the session sidebar collapsed](https://github.com/user-attachments/assets/69fd10cc-1426-4607-86c8-fcf487dce050)

*A research note keeps a chart in the document and the revision conversation beside it.*

### Presentation Mode

Import PowerPoint or generate an editable presentation from project material. Edit slide text, tables, charts, and speaker notes. The side assistant can work from the entire deck, the active slide, a selected object, or annotations. Rehearse in full screen with optional narration and automatic slide advance. Save the reviewed PPTX or PDF to the Knowledge Base.

![Presentation welcome screen with a deck, outlines, and research files in the Knowledge Base](https://github.com/user-attachments/assets/656b54d8-d4ab-4ca5-9a04-211d07473336)

*Start a new deck or drag an existing PowerPoint file in from the Knowledge Base.*

![Slide thumbnails, editing canvas, and speaker notes in an E Fund deck](https://github.com/user-attachments/assets/6998b13f-9ca1-470b-9350-88e1bf65b4fa)

*An E Fund research deck shows thumbnails, the editable slide, and speaker notes together.*

### Image Mode

Start from a gallery template, a prompt, or existing artwork to make posters, event backgrounds, and long graphics. Text, artwork, and brand elements remain editable by layer. Ask the side assistant to update copy, artwork, or layout on the current canvas or within a marked area. Export the reviewed result or reopen saved work from My Images in the Knowledge Base.

![Image app start page with template, prompt, and image options](https://github.com/user-attachments/assets/8e94478b-6c35-427d-a185-f4c050793f33)

*The inspiration gallery shows templates in several formats beside the creation tools.*

![Branded poster canvas with editable layers and the revision conversation](https://github.com/user-attachments/assets/3903bf44-5dd4-4b02-a49a-e223124a848f)

*The branded poster keeps editable layers and the revision request visible together.*

### Knowledge Base Mode

Keep project materials and earlier deliverables available for reuse. Find files by type, source, or favorite. Preview a file or go back to its source conversation when available. Drag it into Work, open it in a compatible application, or find and reference it from the Knowledge Base in the side pane.

![Knowledge Base All Files list with the application sidebar collapsed and the Work pane open](https://github.com/user-attachments/assets/d68b8a33-0b92-4e2a-b0f1-0d3433319274)

*All Files shows sample research materials with the application sidebar collapsed and the Work pane open.*

### Plugins, MCP, and Skills Mode

Manage installed extensions or discover new capabilities in marketplaces and catalogs. MCP connections let agents access external data or tools with the relevant permissions. Skills capture reviewed methods, definitions, and deliverable requirements that can be reused across tasks. Users choose which capabilities to install or authorize and can check the sources and results.

![Plugins landing screen with installed extensions and sample Knowledge Base files](https://github.com/user-attachments/assets/149d684f-79df-4a9c-bcc0-140213d9fb63)

*Review installed extensions with project materials visible in the Knowledge Base.*

![Sample Skills Marketplace catalog with category filters](https://github.com/user-attachments/assets/1b7ee5cb-24db-4864-b11c-52f7a4f73b0c)

*A sample Skills Marketplace catalog shows workflows for research, disclosure review, meeting notes, and deck outlines.*

### Scheduled Tasks Mode

Save recurring work as a scheduled task with a workspace, dedicated conversation, time, time zone, tool permissions, and notification conditions. Check each run and its deliverables in the associated conversation. Local tasks run while the client is open. Group reminders created by Chat agents are delivered by the messaging service and can arrive when the desktop client is closed.

![Seven scheduled tasks and the pre-market briefing schedule and notification settings](https://github.com/user-attachments/assets/bbf2f648-2ae3-41ab-b6fd-edb8a4d83d17)

*Seven sample tasks show weekday, daily, and weekly schedules, with the pre-market briefing settings open.*

### App Creation Mode

Describe the tool you need in chat or arrange its interface and interactions on the prototype canvas. The agent can read and edit the prototype, generate code, and provide an interactive preview. Mark a region to request a change, then publish the reviewed app to the launcher. You can also deploy supported GitHub Vite projects or build and preview Next.js projects from public repositories.

![Create new app welcome screen with inspiration, prototypes, and recent projects](https://github.com/user-attachments/assets/5596e1f5-85bb-4f5c-b727-b9c94602d0d9)

*Describe an application at the entry screen or start by drawing a prototype.*

![Zoomed-in Document Compare prototype canvas with three columns for the old document, new document, and changes](https://github.com/user-attachments/assets/63f7284b-5699-4dad-84f6-34f6704f6edb)

*The Document Compare prototype places the old document, new document, and change list side by side.*

![Application code generation inside a blue pulsing frame, with the build request in the Work pane](https://github.com/user-attachments/assets/a18df148-7b97-4fd2-8500-321cbf326693)

*App Factory shows the code and original request while generating Document Compare from its prototype.*

![Application revision overlay with the requested changes in the Work pane](https://github.com/user-attachments/assets/f81a6264-ee78-400f-8031-38ae8596f646)

*The revision overlay stays visible while an app change requested in Work is applied.*

![The generated Document Compare app showing two PDFs side by side, highlighted changes, and AI analysis](https://github.com/user-attachments/assets/c04f5b10-a7a7-42fd-ab98-ac8455886ad7)

*The generated Document Compare app opens PDF, Word, and text side by side, synchronizes scrolling, filters and explains changes, and exports a CSV change log.*

![Truck Demo during daytime gameplay with the left sidebar collapsed and the Work pane open](https://github.com/user-attachments/assets/5b35d463-3d2f-4002-a00f-521a48f7ded8)

*Truck Demo is an existing GitHub project running interactively inside Odyssey. [Original by Bruno Simon](https://bruno-simon.com/)*

## Research reports

Set the security, as-of date, and analytical assumptions in a Work session. The agent can collect company disclosures and other material into a report covering financial performance, valuation, risks, and open questions. Check the sources and calculations after delivery. Keep the report and its source conversation for later updates. Reports are available as HTML and PDF.

![Report conclusions, HTML and PDF deliverables, and the PDF preview with the session sidebar collapsed](https://github.com/user-attachments/assets/6d4bd7e4-3699-4c4a-8d5c-20aa56018451)

*The company research session keeps its conclusions, HTML and PDF files, and the PDF preview together.*

## Explore and personalization

Open Explore to search past conversations or use Quick Start to follow an interactive walkthrough. Reopen its original session to continue a walkthrough. Applications lists built-in and published apps. After signing in, the Usage tab shows the subscription, remaining quota, and reset times.

![Quick Start in Explore with a signed-in account and available walkthroughs](https://github.com/user-attachments/assets/d2187a51-49c9-4c4e-ac5e-3dacac4cd3fc)

*Choose a walkthrough in Quick Start to try a workflow for research, notes, presentations, or reporting.*

![Signed-in Explore app catalog with the Usage tab available](https://github.com/user-attachments/assets/ff18dd2c-572c-47e4-8ead-334b3cae8c89)

*The signed-in app catalog shows the built-in applications and the app creation entry.*

![Explore usage tab on a signed-in account with subscription and remaining quota](https://github.com/user-attachments/assets/9554ea10-ed03-4131-acf3-7eb9c20086a9)

*The signed-in sample account shows its subscription, remaining usage, and reset times.*

### Theme wallpapers

On macOS and Linux, open Theme wallpapers in Explore, choose a background, and preview its motion before applying it to Work home. You can also provide a reference image or prompt to generate a custom wallpaper. Custom previews and applied backgrounds follow the client’s light or dark appearance.

![Wallpaper gallery in Explore](https://github.com/user-attachments/assets/0df53655-c286-4b1a-8b1c-98be7e41e900)

*Browse backgrounds and preview them in the wallpaper gallery.*

![Dark Work home with an animated background and the sidebar collapsed](https://github.com/user-attachments/assets/cce7a8c6-6137-4368-94ac-be937c9d9275)

*The background is applied to Work home with the left sidebar collapsed.*

![Work home with another background and visible project sessions](https://github.com/user-attachments/assets/4f6b05cd-d48f-4729-9747-b073a5831cf4)

*Project sessions remain accessible from Work home after a background change.*

## Notifications and settings

Notification Center brings together task results, announcements, and invitations to shared boards. View all or unread items and open their details. Enter `/feedback` in Work to send feedback with a screenshot and the conversation’s diagnostic log. Settings manages accounts, models, and appearance. About shows version information, provides updates, and replays the introduction.

![All and Unread filters in Notification Center](https://github.com/user-attachments/assets/818d6383-384f-4b47-b099-f72be718e077)

*Notification Center filters all and unread messages.*

![Account, model, and About entries in Settings](https://github.com/user-attachments/assets/a8f86ad9-d5bf-4def-abab-e79b8ebf77dc)

*Settings provides access to accounts, models, appearance, and version information.*

## Installation and updates

- **macOS Apple Silicon** supports macOS 12 Monterey or later, with a manual installer and a Homebrew cask. [Download the DMG](https://updates.evanarts.com/download/EWork-Odyssey-mac-arm64.dmg)
- **Linux x64** offers AppImage and Debian packages. [Downloads](https://updates.evanarts.com/download/ework-odyssey) · [Linux desktop guide](docs/sherlock-linux.md)
- **Windows x64** uses the EWork Odyssey Dev preview. Check for updates in **Settings → About**. [Download the preview](https://updates.evanarts.com/download/ework-odyssey)

```sh
brew tap awake-ai-lab/tap
brew install --cask ework-odyssey
```

The client supports in-app updates. Homebrew users can also quit the app and run `brew update` followed by `brew upgrade --cask ework-odyssey`. [Installation and migration guide](docs/sherlock-homebrew.md) · [Release notes](docs/releases/)

## Local development

Run `npm ci` and follow the macOS build and launch guide. The client integrates DeepSeek Harness and the source is available under the MIT License. [Local test build guide](docs/sherlock-local-test-runbook.md) · [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) · [MIT License](LICENSE)
