# EWork Odyssey

English · [简体中文](README.zh.md) · [Application modes](#application-modes) · [Install on Mac](#install-and-update-on-mac) · [Windows and Linux downloads](https://updates.evanarts.com/download/ework-odyssey)

## Product overview

EWork Odyssey is an **AI work OS for financial institutions**. Its shared execution environment, or **Harness**, brings project files, conversations, models, tools, and editable applications into one place. An analyst can start with a question, verify a filing and a workbook, and deliver a report, presentation, or app before coordinating the next steps in a group chat.

![EWork Odyssey Work home with research boards, workspaces, and a composer with file and model controls](docs/images/odyssey/work-home.webp)

## Why a financial institution needs its own Harness

Before an investment committee meeting, an analyst is asked to explain a company's earnings growth. A model can read a filing. For this meeting it also needs to know the reporting period, how the team treats exceptional items, what the analyst concluded last quarter, and what the committee needs to decide. **Models will change. The institution still needs its sources, definitions, and reasoning.** Odyssey is designed to keep that context available for review and reuse as the work proceeds.

**The institution-level Harness holds the common ground for a task.** A workspace identifies the project and its files. Conversations record the question, references, decisions, and deliverables. Models provide reasoning, while plugins, MCP connections, and skills supply tools and working methods. An analyst can bring the latest disclosure and last quarter's working papers into a conversation, specify a cutoff date and accounting basis, then decide which findings are sound enough to retain.

**Each vertical application has its own Harness for the work it handles.** What object is in scope? Which actions apply to it? Where can a person inspect the result? Research understands securities, data widgets, and links between them. Spreadsheets work with sheets, cells, and selections. Presentations work with slides, text, and charts. The same finding can become an evidence card on a board, a paragraph in a note, or speaker notes for a selected slide.

**Switching modes carries the task forward and changes the active object.** Move from Research to Spreadsheets in the same conversation and the earlier discussion and files are still available. Reference the current worksheet to check a number. In Presentation, reference the current slide instead. To resume work in a different conversation, find a collected artifact in the knowledge library and choose what to bring along. People still review the evidence and decide which methods are ready to share with a team.

## Application modes

### Work and workspace files

Choose a workspace and drag a file from the Files panel or knowledge library into the composer. Specify the comparison, the calculation basis, and the deliverable you need. The fictional channel review below compares three channels in one table and ends with cards for an editable Excel workbook and PowerPoint deck. Returning to the conversation brings up both the files and the question that led to them.

![Quarterly channel review with the question, comparison, and two deliverable cards](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/conversation.png)

Work restores the last app mode and side tab when you return to a conversation. Search across past conversations and follow a citation back to the original message, or search the Knowledge Library and preview a source file in the side pane. Signed-in users with access to Seedance can generate video from text or a referenced image. Specify the duration, aspect ratio, resolution, and audio, then track progress and play or download the MP4 from the result card. The Work composer also supports dictation.

### Chat and personal agents

Use the organization directory to start a direct or group chat, or add a contact from another organization by user ID. New messages can show desktop notifications and unread badges. Quote a message in a reply, react, forward a selection as a bundle, preview attachments, or share an annotated screenshot or screen recording. The side chat can summarize a discussion, extract action items, and put a suggested reply in the composer for your review.

Create personal agents with their own models, roles, assigned knowledge libraries, and editable memories. Invite your own agents into a group and assign work by mentioning them or replying to their messages. Within their permissions, they can summarize visible group history, delegate to other agents in the group, show live progress, and deliver files back to the same group. You can also authorize your agent to operate your desktop or the EWork browser, or ask it to send a specific local file back to the group. Starting in 1.9.5, you can explicitly ask your agent to send a text message to a contact or a group you've joined, either immediately or on a schedule. Messages carry an agent label, and group reminders can arrive while the desktop client is closed. Ask Athena to create a named presentation or spreadsheet and read back any images or values it adds.

![An investment committee group chat with a quoted task, the research agent's review checklist, and a labeled reminder](docs/images/odyssey/chat-group.webp)

### Research boards

On first launch, open **Boards → Personal boards → 自选研究看板** (Watchlist Research Board). Five stocks and two indices are already in the watchlist. Read the market indices across the top, then select a security to compare daily candles, volume, and moving averages. XCMG is selected below. Change the list to match your coverage and rearrange the widgets. Use the side chat to build a research workspace around an industry, event, or portfolio, or invite colleagues to a shared board.

![The built-in watchlist board with market indices, seven watchlist entries, and XCMG daily candles](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/watchlist.png)

The board shows how a research Harness organizes evidence around a security. Select China Yangtze Power and the linked quote, news, and company filings follow the selection. Open a filing to check the original disclosure. The source and retrieval time under each widget help you establish what was known at the time. Prices pictured here are snapshots.

![Quotes, news, and company filings for China Yangtze Power, with source and retrieval information](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/watchlist-sources.png)

### Browser

Keep source documents in separate browser tabs while the project conversation stays on the right. Bookmark a recurring disclosure site and use recent visits or downloads to find material again. For example, while preparing working papers, check the publication date and reporting period against the original filing and note which passage supports the argument. You can return to the same source when a later disclosure changes the comparison.

![Dark browser workspace with tabs, bookmarks, recent visits, and the side conversation](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/browser.png)

### Knowledge library

The library makes a delivered file available for another task. Browse collected research, notes, spreadsheets, images, or favorites. Project entries show the workspace or source conversation. For next month's channel report, find the prior workbook here, inspect its origin, then drag it into a new conversation. That preserves the distinction between selecting a useful source and assuming that every old conclusion still applies.

![Collected workbooks and presentations with their workspace or source conversation](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/knowledge.png)

### Spreadsheets

Import an Excel workbook or CSV, edit cells, select a range, and discuss the current worksheet or selection. In the example, organic search rises from 320 to 440 orders while total orders rise from 800 to 960. The **75% is a share of additional orders**: 120 out of the 160 gained. The reviewer can check the rows and denominator before the figure appears in a presentation.

![Quarterly orders, net growth, and share of new orders in the sheet beside the conversation](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/spreadsheet.png)

### Notes and documents

Notes retain the reasoning behind a result. Start with a blank note or import a PDF, Word (.docx), TXT, or Markdown file. Choose “Add to note” under a reply, then edit the table and prose, record sources, or identify an open question. In the channel review, the 120 additional orders are a checked fact. Whether the channel merits more spending is a question for the next review. The side conversation can reference the current note to help examine that argument, and the author decides what to revise.

![Editable channel analysis in a note with the original conversation alongside it](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/notes.png)

### Company research reports

Open the guided research report under Explore to follow a report from brief to delivery. The built-in Tencent example establishes an as-of date, distinguishes disclosures from calculations and scenario assumptions, and organizes the financial analysis, valuation, risks, and follow-up questions. It delivers HTML and PDF versions for review against the underlying evidence and calculations. This dated, prerecorded example illustrates the workflow and its output.

![Built-in Tencent research example showing completed tasks, report deliverables, and the PDF preview](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/report.png)

### Presentations

Choose “Open in Presentation” on a PPTX card to inspect and edit the deck slide by slide. Decide what the audience should remember, select the slide that makes that point, and reference it when asking for speaker notes. Edit text, charts, and speaker notes directly. Present full screen, have Odyssey read the notes and advance the slides, or save a PowerPoint or PDF copy to the Knowledge Library. The example slide emphasizes the 75% contribution. Its speaker notes can explain the denominator and why conversion rates still need checking.

![Channel review with the current slide, thumbnails, and a draft request for speaker notes](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/presentation.png)

### Images

Use the image app to turn reviewed material into a poster, event backdrop, or long-form graphic. Choose a template in the right format and open it on the canvas to edit layers, text, and layout, or start from a prompt. A research conference can have a wide stage backdrop and a separate mobile graphic, each with its own editable composition. Ask the side chat to revise a title or background and watch the edits appear layer by layer on the canvas. Saved work is available under My Images in the knowledge library.

![Dark image gallery with templates, aspect ratios, and actions to use a design](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/image.png)

### App Factory

Select **Create new app** in the home screen shortcuts. Describe what you need in the side chat, or sketch a layout on the prototype canvas. The agent can read and edit the current prototype and build an interactive preview from it. The same entry point can deploy supported Vite projects from GitHub and build and preview full-stack Next.js apps from public GitHub repositories.

![Editable document comparison prototype showing three columns and file import controls alongside the conversation that created it](docs/images/odyssey/app-factory-prototype.webp)

**极品卡车** (Truck Demo) shows an existing project running inside Odyssey. Use the arrow keys to drive and press M to open the map. [Bruno Simon's interactive 3D portfolio](https://bruno-simon.com/)

![A red truck in the interactive 3D scene running inside EWork Odyssey](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@1ab2a5190e1b6e29b326fb06fb5fee728d600f81/docs/odyssey/app-factory-truck-run.png)

To request a change, select a control or mark a region in the preview and send the annotation to chat. Once ready, publish the app to open it from the home screen. App management shows the version and listing status and lets you update the name, description, and icon.

![Truck Demo app management showing the name, description, truck icon, version, and listing status](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@1ab2a5190e1b6e29b326fb06fb5fee728d600f81/docs/odyssey/app-factory-truck-manage.png)

### Document Compare

Select the Document Compare case under **Explore → Quick Start** to see the workflow from prototyping and generating the app to reviewing two PDFs and publishing. The app compares PDF, Word, and text documents side by side. It highlights additions, removals, and edits, synchronizes scrolling, and supports continuous PDF viewing. Review each change, ask an available model to interpret the differences, and export the results to CSV for review.

![Document Compare showing two PDF versions side by side, with changes highlighted and explained](docs/images/odyssey/document-compare.webp)

### Explore and theme wallpapers

Explore includes guided cases for research boards, freeform building, spreadsheets, notes, presentation generation and editing, research reports, posters, and document comparison. Return to the original conversation to resume a case after navigating away. Open **Explore → Applications** to browse and launch built-in apps or your own.

![Explore's built-in workflow demos, with the Document Compare case selected](docs/images/odyssey/explore.webp)

On macOS and Linux, open **Explore → Theme Wallpapers** to generate a custom animated wallpaper from a prompt or reference image. Choose an animation style, preview it, then save and apply the wallpaper. Its thumbnail and applied background follow the client's light or dark theme.

![Custom wallpaper preview with animated ASCII characters tracing the image subject](docs/images/odyssey/animated-wallpaper.webp)

### Plugins, MCP, and skills

Extensions bring an institution's tools and methods into the workflow. The plugin manager shows what is installed and enabled. MCP connections expose external tools, while skills describe how a task should be performed and what it should deliver. For example, a research skill can specify the evidence a report needs, an enabled data tool can retrieve it, and a reviewer can check the definitions and findings before delivery. Enter `/feedback` in Work to report an issue with optional screenshots and the current conversation's diagnostic log. The confirmation appears in the same conversation.

![Plugin manager showing enabled capabilities and the MCP and skills entries](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/plugins.png)

### Scheduled tasks

Give recurring work a workspace and a dedicated conversation, then set its frequency, time zone, notification condition, and permitted tools. A research team might schedule a weekday review of company announcements and ask for a notification when something important changes. The run history and output let a reviewer trace the reason for an alert. Local scheduled tasks run while the client is open. Agent reminders scheduled in Chat can still be delivered to their group after the desktop client closes.

![Dark task editor with the target workspace, recurrence, notification conditions, and tool permissions](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@3d0b849693deadfa6f8da84c2c4d3cb40c1918d8/docs/odyssey/scheduled.png)

## What carries into the next review

After a report is delivered, a colleague needs to know what supported the conclusion and what evidence could change it. Project files, conversations, and editable outputs provide that starting point today. The longer-term aim is for institutions to turn reviewed methods into shared templates, skills, and workflows that future models can use within the appropriate permissions. A practical test comes with the next earnings release: can the team find the original evidence, apply the same definitions, and explain why its judgment changed?

## Install and update on Mac

[Download the Apple Silicon DMG](https://updates.evanarts.com/download/EWork-Odyssey-mac-arm64.dmg) for a manual installation.

The Homebrew cask supports Apple Silicon Macs running macOS 12 Monterey or later. With [Homebrew](https://brew.sh/) installed, run:

```sh
brew tap awake-ai-lab/tap
brew install --cask ework-odyssey
```

Open EWork Odyssey from Applications. To update, quit the client and run:

```sh
brew update
brew upgrade --cask ework-odyssey
```

The client also offers in-app updates. [Read the release notes](docs/releases/). If you installed it manually, follow the [Homebrew migration guide](docs/sherlock-homebrew.md).

## Linux x86_64

Linux uses the shared EWork Odyssey source and builds AppImage and Debian packages. See the [Linux desktop guide](docs/sherlock-linux.md) for installation, builds, updates, and platform support.

## Windows x64 development preview

Windows uses the EWork Odyssey Dev preview channel. Check for updates under **Settings → About**. [Windows and Linux downloads](https://updates.evanarts.com/download/ework-odyssey)

## Local development

Run `npm ci` after cloning. Follow the [local test build guide](docs/sherlock-local-test-runbook.md) to build and launch the macOS client. The source is available under the [MIT License](LICENSE). The client integrates [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). Third-party components retain their own licenses.
