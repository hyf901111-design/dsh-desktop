# EWork Odyssey

English · [简体中文](README.zh.md)

EWork Odyssey is an **AI work OS** that runs on your Mac. The workspace on the left keeps project conversations and files together. The application in the center is yours to edit. The conversation on the right lets you ask AI to work on the object in front of you. A research question can start with a source in the browser, move to a board to compare evidence, then to a workbook to check the numbers and a deck to present them. The project retains the question and its materials. You choose which sheet or slide the assistant should reference.

## Start with the built-in stock research board

On first launch, open **Boards → Personal boards → 自选研究看板** (Watchlist Research Board). The board comes with five stocks and two indices. Scan the market indices at the top, then select a row in the watchlist to change the quote panel. Here, XCMG is selected, with daily candles, trading volume, and moving averages visible beside the list.

![Built-in watchlist board in the macOS client showing its sidebar entry, market indices, seven watchlist entries, and XCMG daily candles](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/watchlist.png)

The watchlist links to quotes, news, and company announcements. Selecting a different stock changes the linked views. Open an announcement to read its source, add your own symbols, rearrange the board, or delete the example. The figures in the screenshot reflect the time of capture. Each market widget provides its source and refresh status.

![With China Yangtze Power selected, quotes, news, and company filings follow the same stock and show their data sources](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/watchlist-sources.png)

## Install and update on Mac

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

The client also offers in-app updates. If you installed it manually, follow the [Homebrew migration guide](docs/sherlock-homebrew.md).

## How the applications work together

Choose a workspace on Home, start a conversation, or open an application directly. Two kinds of context travel through the work. A conversation records the question, decisions, and deliverables. The active application supplies the object you can work on now. In Research you can add a reply to the canvas. In Presentation you can add content to the deck. In Spreadsheets the side conversation can reference the current sheet.

![The workspace selector, composer, and application shortcuts on the client home screen](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/home.png)

### Conversation and deliverables

Drag a file from the Files panel or knowledge library into the composer to ask about that material. In this fictional quarterly review, the question is which channel contributed the most new orders. The reply compares three channels and ends with cards for the editable workbook and presentation.

![Quarterly review with the original question, channel comparison, and Excel and PowerPoint deliverable cards](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/conversation.png)

### Browser and knowledge library

Open source material in browser tabs, bookmark pages, check downloads, and revisit browsing history. The knowledge library collects project artifacts and lets you browse research boards, notes, sheets, and images. Below, the sheet shows its workspace, and the delivered files identify their source conversation.

![New browser tab with the address bar, bookmarks, history, and side conversation](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/browser.png)

![Library listing of the channel workbook and deck with their workspace or source conversation](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/knowledge.png)

### Spreadsheets and notes

Organic search rose from 320 to 440 orders. Total orders rose from 800 to 960. The **75% is a share of additional orders**: 120 out of 160. Open the sheet to compare the rows, edit a cell, or ask a follow-up that references the current worksheet.

![Editable workbook comparing quarterly orders, net growth, and each channel’s contribution alongside the sheet-aware conversation](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/spreadsheet.png)

Use Notes to record the reasoning behind the figures. Choose “Add to note” under a reply, then add the question that still needs evidence, such as which search terms brought in the new visitors. The table and text are available to edit when you return.

![Channel analysis added to a note, with the original conversation alongside it](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/notes.png)

### Presentations and images

Choose “Open in Presentation” on a PPTX card to edit the deck slide by slide. The first slide here makes one point: organic search contributed 120 additional orders. Select it and reference the current slide in the conversation to draft speaker notes.

![Two-slide channel review with the opening slide selected and a draft speaker-notes request on the right](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/presentation.png)

The image app offers templates for posters, event backdrops, and long-form graphics. Open a template to edit layers and text on the canvas, or start from a prompt. Saved work can be found under My Images in the knowledge library.

![Image application gallery with templates in different formats and shortcuts to use them](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/image.png)

### Plugins and scheduled tasks

Plugins lists installed and enabled capabilities, with sections for apps, MCP, and skills. The Computer Control entry shown here supports work that involves other desktop applications. The switch shows whether it is enabled.

![Plugin manager showing the Computer Control switch and the apps, MCP, and skills sections](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/plugins.png)

Use scheduled tasks for recurring work, such as collecting new company announcements on weekdays in a dedicated project conversation. Choose the schedule, time zone, notifications, and permitted tools. The local scheduler runs while the client is open.

![Task creation with the target workspace, schedule, notification conditions, and tool permissions](https://cdn.jsdelivr.net/gh/awake-ai-lab/homebrew-tap@27287ffd1c707513fcaa3e1174a5d6e66aeb922e/docs/odyssey/scheduled.png)

## Local development

Run `npm ci` after cloning. Follow the [local test build guide](docs/sherlock-local-test-runbook.md) to build and launch the macOS client. The source is available under the [MIT License](LICENSE). The client integrates [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). Third-party components retain their own licenses.
