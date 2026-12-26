# EWork Odyssey

English · [简体中文](README.zh.md)　|　[Work home](#work-home) · [Application modes](#application-modes) · [Explore and personalization](#explore-and-personalization) · [Installation and updates](#installation-and-updates) · [Download](https://updates.evanarts.com/download/ework-odyssey?lang=en)

EWork Odyssey is an AI work OS for financial institutions. On one desktop, you and your agent can check a filing, verify figures in a workbook, refine a conclusion in a note and bring it into a presentation. The original session keeps the evidence and the work in progress together.

![Recent sessions, the workspace picker and app shortcuts on Home](./docs/images/odyssey/guide/en/work-home.webp)

*Resume the sector briefing from the sidebar or start a new session.*

## Product design and architecture

### Context is all you need

When research moves from a web page to a presentation, it’s easy to lose track of where a number came from, how it was calculated or why a chart changed. Odyssey keeps the goal, sources, assumptions and results in one session as you switch apps. The page in view, the cells or chart you select and the permissions you grant tell the agent what to work on next.

With long-term memory enabled, your **primary agent** learns recurring preferences and carries them into relevant new sessions. You can review, edit or delete those memories. Access to the original files still follows your Knowledge Base permissions.

### How the system fits together

| Component | Role |
| --- | --- |
| Workspaces and sessions | A workspace defines which files are in scope. A session keeps your request, the steps taken and the results together so you can resume the work. |
| Application modes | Work on a page, workbook, document or canvas alongside the conversation and reference files. You and the agent edit the same material. |
| Agents and tools | The primary agent coordinates specialists. DeepSeek Harness runs tools with the selected model and permissions. Skills capture methods you can reuse. |
| Knowledge and memory | The Knowledge Base stores source files and results. Memory holds preferences. Choose which materials and conventions to bring into a new project. |

## Work home

Select Home to start a session, or find a board, note or file by workspace or recency. Drag the sidebar to resize or collapse it and reorder the apps you use most. Recent sessions stay in sync across modes. Reopening a session restores its app and side panel.

**Models and permissions** · Choose a workspace, attach files or reference the Knowledge Base, then set tool permissions. Type or dictate your request, follow progress and open the results for editing. The built-in plan includes Doubao, Kimi, MiniMax, DeepSeek and GLM models.

![Model list above the Home composer](./docs/images/odyssey/guide/en/model-picker.webp)

*The current task uses DeepSeek V4 Pro. The menu also lets you add a custom model.*

### Siren voice commands

**Beta on macOS** · Sign in and start Siren from the sidebar. Say several steps and pause. Siren follows them in order, using the current page, selection and filters. Point to a control, ask what it does, then say “click that.” If several items have the same name, choose one by number.

<table>
<tr>
<td width="33.33%" valign="top" align="center">

![Siren hears a request to open a board](./docs/images/odyssey/guide/shared/siren-open-board.webp)

*Open the research board*

</td>
<td width="33.33%" valign="top" align="center">

![Siren recognizes two selected cards](./docs/images/odyssey/guide/shared/siren-compare-cards.webp)

*Compare these two cards*

</td>
<td width="33.33%" valign="top" align="center">

![Siren hears a navigation command](./docs/images/odyssey/guide/shared/siren-next-page.webp)

*Go to the next page*

</td>
</tr>
</table>

On a research board, name the cards you want to compare. In a spreadsheet, ask for a value by column name, total a filtered range or change a cell. In a presentation, specify a slide and revise its title, body or speaker notes.

![Valuation inputs, a sensitivity table and dividends on a research board](./docs/images/odyssey/guide/shared/research-valuation.webp)

*The valuation tab brings earnings per share, valuation assumptions and past dividends together.*

## Application modes

| Task | Apps and features |
| --- | --- |
| Collaborate | [Chat](#chat-mode) · [Digital E Fund](#digital-e-fund-mode) · [Primary agent and memory](#primary-agent-and-memory) · [Agent inbox](#agent-inbox) |
| Research and analyze | [Research boards](#research-board-mode) · [Build a workspace](#building-a-research-workspace) · [Browser](#browser-mode) · [Spreadsheets](#spreadsheet-mode) · [Research reports](#research-reports) |
| Create content | [Notes and AI Copilot](#notes-mode) · [Presentations](#presentation-mode) · [Images](#image-mode) · [Video generation](#generate-video-in-a-work-session) |
| Manage knowledge and automate work | [Knowledge Base](#knowledge-base-mode) · [Plugins, MCP and skills](#plugins-mcp-and-skills-mode) · [Scheduled tasks](#scheduled-tasks-mode) |
| Build apps | [Create an app](#app-creation-mode) · [Publish from a session](#publish-an-app-from-a-session) |

This guide covers 2.0.6 and the features marked as previews. Screens use sample data. Some examples retain the original Chinese interface and source material. Availability depends on your account and enabled services.

### Chat Mode

Start a direct or group conversation from the company directory, or add a contact from another organization by user ID. Quote, forward or react to messages, edit recalled text and share files, screenshots or screen recordings. Search takes you to the original message. The assistant can summarize the discussion, list action items and draft a reply.

![Contacts, three agents and the Friday workshop conversation](./docs/images/odyssey/guide/en/chat-with-agents.webp)

*Three agents suggest an exercise, sample minutes and a template for turning meeting notes into action items.*

**Create and invite an agent** · In Contacts, describe the job or configure the name, avatar, role, model, skills, knowledge sources and permissions. Each agent has its own memory. Invite it to a group and @mention it to assign work or set a reminder. Files return to the same group, where members can preview documents and web pages in the side panel.

![The new agent form with model, avatar, role, skills and access settings](./docs/images/odyssey/guide/en/create-agent.webp)

*The agenda planner assigns an owner and a time slot to each topic.*

### Digital E Fund Mode

**App preview** · Find a colleague’s digital twin, their primary agent, in a 3D office. Ask a question directly or invite several agents to a meeting to discuss a topic and divide the work. The side panel keeps their contributions, assignments and results together. Reopen a topic to follow up on a specific task.

![Agents around a meeting table with a running transcript on the right](./docs/images/odyssey/guide/shared/digital-efund-meeting.webp)

*In this local demo, the agents plan a 30-minute workshop on turning meeting notes into action items.*

<table>
<tr>
<td width="50%" valign="top" align="center">

![Digital E Fund office and meeting panel](./docs/images/odyssey/guide/shared/digital-efund-office.webp)

*Invite colleagues’ agents to a meeting.*

</td>
<td width="50%" valign="top" align="center">

![Agents back at their desks with the meeting output in the side panel](./docs/images/odyssey/guide/shared/digital-efund-results.webp)

*The meeting produces a timed agenda, an action template and an invitation.*

</td>
</tr>
</table>

### Primary agent and memory

Go to **Explore → My twin** to search, edit or delete long-term memories. Your primary agent can reuse writing conventions, chart annotations and delivery preferences in later sessions. The preview adds separate group memory. Team conventions saved there apply across groups and stay out of private chats.

![Long-term memory controls and three saved preferences in My twin](./docs/images/odyssey/guide/en/agent-memory.webp)

*A saved preference calls for the E Fund template and a source on every chart.*

#### Agent inbox

Contacts can reach your primary agent from your profile or your avatar in a direct chat. Both open the same thread. The agent inbox appears alongside your other conversations in chronological order. Open it to review unread messages by visitor, see what the agent has already said and reply as yourself.

![Agent inbox with unread counts and a visitor’s conversation](./docs/images/odyssey/guide/en/agent-inbox.webp)

*A visitor checks the deadline and asks whether last time’s example can be reused.*

### Research Board Mode

Add indices, watchlists, prices, news and filings from the component library. Link cards so that selecting a security updates the chart and disclosures together. Check units, sources and timestamps on the cards.

![Research Board start screen beside reports and workbooks in the Knowledge Base](./docs/images/odyssey/guide/en/research-board-start.webp)

*Choose research files for the new board.*

<table>
<tr>
<td width="50%" valign="top" align="center">

![Wuliangye selected in a watchlist linked to prices, news and filings](./docs/images/odyssey/guide/shared/research-watchlist.webp)

*Selecting Wuliangye updates the price chart and filings together.*

</td>
<td width="50%" valign="top" align="center">

![News and company filings side by side on the board](./docs/images/odyssey/guide/shared/research-news-and-filings.webp)

*Check the timing of news coverage against company filings.*

</td>
</tr>
</table>

**Research tools preview** · Compare annual reports across companies, review World Bank indicators by year or compare US Treasury yields by maturity.

#### Building a research workspace

Describe the securities, time period and measures in the side panel. The agent plans the tabs, then builds charts, tables and source cards. Arrange the cards, schedule refreshes where supported and share the board with colleagues.

<table>
<tr>
<td width="50%" valign="top" align="center">

![Planning card beside the research request](./docs/images/odyssey/guide/shared/research-board-plan.webp)

*The plan covers performance, valuation and filings.*

</td>
<td width="50%" valign="top" align="center">

![The first five component cards and the overall progress indicator](./docs/images/odyssey/guide/shared/research-board-components.webp)

*The first five cards appear. The panel tracks all 15.*

</td>
</tr>
</table>

Choose dark, light, Bloomberg or E Fund styling when you create a board. You can switch themes later without rearranging the cards.

<table>
<tr>
<td width="50%" valign="top" align="center">

![Sector board with prices, earnings trends and peer comparisons](./docs/images/odyssey/guide/shared/research-board-results.webp)

*Compare three distillers on the dark board.*

</td>
<td width="50%" valign="top" align="center">

![The same research workspace in the E Fund theme](./docs/images/odyssey/guide/shared/research-board-efund.webp)

*The E Fund theme keeps the same cards and layout.*

</td>
</tr>
</table>

### Browser Mode

Browse in tabs and revisit sources through bookmarks, history and downloads. The project conversation and files stay open beside the page. With permission, the agent can read a page, locate a passage or interact with a site, then bring the material and its source back to the project.

![A new browser tab beside the project library](./docs/images/odyssey/guide/en/browser-start.webp)

*Reference files stay in view in a new tab.*

![Corporate email sign-in with the sidebar collapsed and Work open](./docs/images/odyssey/browser-mail.webp)

*The project thread stays open beside corporate email.*

### Spreadsheet Mode

Start a workbook or import Excel or CSV data from your computer or the Knowledge Base. Select a range to clean values, write formulas, plot a chart or build an interactive model. The workbook keeps the original data, formulas and assumptions together so you can check a calculation before using it in a note or deck.

<table>
<tr>
<td width="50%" valign="top" align="center">

![Spreadsheet start screen alongside saved workbooks](./docs/images/odyssey/guide/en/spreadsheet-start.webp)

*Create a workbook or drag one in from the library.*

</td>
<td width="50%" valign="top" align="center">

![Two growth series plotted over the source worksheet](./docs/images/odyssey/guide/shared/spreadsheet-trends.webp)

*The chart shows profit and operating cash flow diverging.*

</td>
</tr>
</table>

![Cash flow breakdown with a waterfall chart and a collections slider](./docs/images/odyssey/guide/shared/spreadsheet-cash-flow.webp)

*Adjust collections and check how receivables and inventory affect operating cash flow.*

### Notes Mode

Import a PDF, Word document, text file or Markdown file. Keep quotations, charts and analysis together in one note. Select a passage to have the assistant check the evidence or suggest a revision. Review the result before applying it to the text.

![New note and import options beside research documents](./docs/images/odyssey/guide/en/notes-start.webp)

*Start a note from source documents and keep the references with it.*

**AI Copilot** flags questionable figures, reasoning or wording at the review level you choose. Open a flag to inspect the source values and calculations, then decide whether to keep the original or apply the edit.

![AI Copilot review levels in the note editor](./docs/images/odyssey/guide/shared/notes-ai-copilot-level.webp)

*Select Strict to review the entire research note.*

![A flagged growth rate in the note with source figures and calculations on the right](./docs/images/odyssey/guide/shared/notes-ai-copilot-review.webp)

*AI Copilot catches a year-over-year figure labeled as quarterly growth and shows both calculations.*

### Presentation Mode

Import a PPTX or build an editable deck from project files and a template. Annotate a chart, ask the agent to revise one slide or draft speaker notes throughout the deck. Rehearse in full screen with narration and automatic slide advance. Save the finished PPTX or PDF to the Knowledge Base.

![Presentation start screen with templates and reference files](./docs/images/odyssey/guide/en/presentation-start.webp)

*Choose a presentation template and source files.*

<table>
<tr>
<td width="50%" valign="top" align="center">

![Selected chart, annotation and speaker notes in an E Fund deck](./docs/images/odyssey/guide/shared/presentation-chart-annotation.webp)

*Mark the chart and ask to keep its data and brand colors.*

</td>
<td width="50%" valign="top" align="center">

![Updated horizontal bar chart and speaker notes](./docs/images/odyssey/guide/shared/presentation-revised-chart.webp)

*Review the horizontal bars and notes on the original slide.*

</td>
</tr>
</table>

### Image Mode

Start with a template, prompt or reference image. Edit text, artwork and brand elements on separate layers, or mark a region for the agent to revise. Export the result or save it to the Knowledge Base. Reopen it in My Images to keep working with the original layers.

<table>
<tr>
<td width="50%" valign="top" align="center">

![Poster, event backdrop and banner templates in the gallery](./docs/images/odyssey/guide/en/image-gallery.webp)

*Choose a portrait poster or a landscape backdrop.*

</td>
<td width="50%" valign="top" align="center">

![Brand poster, editable layers and the revision request](./docs/images/odyssey/guide/shared/image-layers.webp)

*The new image and headline keep the original logo, layout and editable text layers.*

</td>
</tr>
</table>

#### Generate video in a work session

With Seedance access, use an image as a reference and specify the length, aspect ratio and sound. Follow-up changes to images, storyboards or video keep the original brief in the same session. Preview the result and download it from the desktop app.

![Video preview with speed controls and a download button](./docs/images/odyssey/guide/en/video-preview.webp)

*Review the product clip at different speeds or save the MP4.*

### Knowledge Base Mode

Filter files by type, source or favorites. Preview, download or organize a document in the side panel. When there’s a record of its origin, return to the source session. Drag a file into a conversation to cite it, or keep editing it in Spreadsheets, Notes or Presentations.

![All files in the Knowledge Base, filters and the Work panel](./docs/images/odyssey/guide/en/knowledge-base-files.webp)

*Find the original workbook, research report and deck template in All files.*

**File access** · Only you can search your entire library in a private chat with your own agent. Grant access to groups and individual contacts separately. Contacts can query approved cloud files while you’re offline. Your computer needs to be online for a group to query a local folder.

![Separate access switches for contacts and groups](./docs/images/odyssey/guide/en/knowledge-base-access.webp)

*In this example, contacts can query approved cloud files in direct chats. Group access is off.*

### Plugins, MCP, and Skills Mode

Install plugins and skills from the marketplace or team catalog. Connect external data and tools through MCP and configure permissions in the side panel. Turn analysis steps, validation rules and delivery requirements into a skill for the primary agent or a specialist.

<table>
<tr>
<td width="50%" valign="top" align="center">

![Installed plugins and connection controls beside the library](./docs/images/odyssey/guide/en/plugins.webp)

*Check installed extensions and connection status.*

</td>
<td width="50%" valign="top" align="center">

![Skill marketplace with filters and installable skills](./docs/images/odyssey/guide/en/skill-marketplace.webp)

*Find skills for citations, filing checks and meeting minutes.*

</td>
</tr>
</table>

**Share skills** · Authorized colleagues can use an agent’s synced skill instructions even when you’re offline. Deselect the skill to revoke access.

![Two skills enabled for the primary agent in My twin](./docs/images/odyssey/guide/en/agent-skills.webp)

*The primary agent has access to report writing and slide editing.*

### Scheduled Tasks Mode

Set the schedule, time zone, workspace, tools and notification rules in the side panel. Each task has its own session with past runs and results. Confirm before running a task immediately or deleting it. Local tasks require the desktop app to be running. Group reminders can arrive while you’re offline.

![Eight scheduled tasks and the weekly brief settings](./docs/images/odyssey/guide/en/scheduled-tasks.webp)

*Every Friday at 16:30, the weekly brief draws on boards and notes and cites each chart’s source.*

### Research reports

Specify the subject, cutoff date and methodology in a work session. Use filings to draft the report, check financial figures and valuation assumptions against their sources, and review risks and open questions. Deliver HTML or PDF, then return to the session to update the report with its original evidence at hand.

![Valuation assumptions and delivered files beside the report preview](./docs/images/odyssey/guide/shared/research-report.webp)

*Check the report against the valuation assumptions recorded in the session.*

### App Creation Mode

Describe a tool or sketch its layout and interactions on a canvas. The agent turns the prototype into code. Try the working preview, then select an area and describe the change. You can also deploy a compatible Vite project or build and preview a Next.js app from a public repository.

<table>
<tr>
<td width="50%" valign="top" align="center">

![App creation options and reference files](./docs/images/odyssey/guide/en/create-app.webp)

*Start with a blank prototype or resume a recent project.*

</td>
<td width="50%" valign="top" align="center">

![Prototype with the original, revised document and change list](./docs/images/odyssey/guide/shared/app-prototype.webp)

*Arrange two documents beside the change list.*

</td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top" align="center">

![Code being generated from the prototype](./docs/images/odyssey/guide/shared/app-generation.webp)

*Generate the comparison tool from the prototype.*

</td>
<td width="50%" valign="top" align="center">

![Revision overlay with the follow-up request on the right](./docs/images/odyssey/guide/shared/app-revision.webp)

*Request a change in the same project and refresh the preview.*

</td>
</tr>
</table>

#### Publish an app from a session

Publish a web file, preview or interactive component to My Apps on this device. You can add a shortcut to the side panel’s **+** menu. Both the main workspace and the side panel use the same saved data. Return to the original session to edit the app and publish a new version.

![Publishing panel with a preview, name, icon and side-panel shortcut](./docs/images/odyssey/guide/en/publish-app.webp)

*Publish the comparison tool and add it to the side panel’s + menu.*

![Two documents with synchronized scrolling, change filters and export controls](./docs/images/odyssey/guide/shared/document-comparison.webp)

*Scroll both versions together, filter changes, review the explanation and export a CSV.*

## Explore and personalization

Explore searches across sessions, boards and notes. Its six tabs bring together guided demos, apps, recent files, your primary agent, desktop appearance and subscription usage.

**Quick start** offers nine guided demos. If you leave partway through, resume at the step where you stopped.

![Quick start and its guided demos in Explore](./docs/images/odyssey/guide/en/explore-quick-start.webp)

*Try the watchlist walkthrough.*

**Applications** lists built-in apps and tools you’ve published. Open a recent project to continue the original conversation.

**Recent** sorts files by last use. Select a document to preview it in the side panel or open the Knowledge Base to organize it.

<table>
<tr>
<td width="50%" valign="top" align="center">

![Application directory and the shortcut to create an app](./docs/images/odyssey/guide/en/explore-applications.webp)

*Open a research board or start building an app.*

</td>
<td width="50%" valign="top" align="center">

![Recent decks, documents and workbooks](./docs/images/odyssey/guide/en/explore-recent.webp)

*Reopen a recent sector brief.*

</td>
</tr>
</table>

**My twin** summarizes your primary agent’s role, memory, knowledge and skills. Flip the badge to check the model and access settings. Edit each section from the card. Summaries refresh daily. The preview also includes a 3D avatar editor.

![The primary agent’s badge and summaries of role, memory and skills](./docs/images/odyssey/guide/en/explore-my-twin.webp)

*Review saved preferences and enabled skills beside the badge.*

**Wallpapers** lets you choose a built-in background or add an image. On macOS and Linux, you can also use motion wallpapers or generate a background from a prompt or reference image.

![Wallpaper previews and the option to add an image](./docs/images/odyssey/guide/en/explore-wallpapers.webp)

*Preview a background or add a personal image.*

Sign in and open **Usage** to check your plan, remaining allowances and reset times.

![Subscription, five-hour and weekly allowances and reset times](./docs/images/odyssey/guide/en/explore-usage.webp)

*The sample account has 68% of its five-hour allowance and 43% of its weekly allowance left.*

## Installation and updates

[Official downloads](https://updates.evanarts.com/download/ework-odyssey?lang=en) · [Installation guide](https://updates.evanarts.com/download/ework-odyssey?lang=en&guide=1) · [Release notes](docs/releases/)

- **macOS · Apple silicon** · [Download the DMG](https://updates.evanarts.com/download/EWork-Odyssey-mac-arm64.dmg). Requires macOS 12 or later. Open the disk image and drag EWork Odyssey into Applications.
- **Windows · x64** · [Download the EXE](https://updates.evanarts.com/download/ework-odyssey-windows-x64-setup.exe). Run the installer for EWork Odyssey Dev, the Windows developer preview.
- **Linux · x64 / ARM64** · [x64 AppImage](https://updates.evanarts.com/download/ework-odyssey-linux-x64.AppImage) · [ARM64 AppImage](https://updates.evanarts.com/download/ework-odyssey-linux-arm64.AppImage). On a glibc system, run `uname -m`. Choose x64 for `x86_64` or ARM64 for `aarch64`. Quit the previous Debian client if installed, then make the AppImage executable before opening it. [Linux desktop guide](docs/sherlock-linux.md)

On a Mac, you can also install with Homebrew.

```sh
brew tap awake-ai-lab/tap
brew install --cask ework-odyssey
```

Check **Settings → About** for updates. To update with Homebrew, quit the app and run the following commands. [Installation and migration guide](docs/sherlock-homebrew.md)

```sh
brew update
brew upgrade --cask ework-odyssey
```

## Local development

Run `npm ci` in the source directory and follow the [local test build guide](docs/sherlock-local-test-runbook.md) to build and launch the macOS app. The desktop client integrates [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). The source is available under the [MIT License](LICENSE).
