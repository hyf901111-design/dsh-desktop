# EWork Odyssey

English · [简体中文](README.zh.md)

EWork Odyssey is a desktop workspace for working on a project with AI. A single question can take you from source material to a spreadsheet you need to check, then to a presentation someone else needs to edit. Odyssey keeps those materials in one project. Open a workbook, note, research board, or deck in the center and use the conversation on the right to work with its contents. You can edit a cell yourself or select a slide before asking the assistant to help with the next step.

![EWork Odyssey with an editable channel review deck in the center and a draft request for speaker notes on the right](docs/images/odyssey-presentation.webp)

Here, the author is editing a quarterly channel review and drafting a request for speaker notes. The walkthrough below traces the headline on that slide back to its source. All three screenshots come from the macOS client and use the same fictional dataset.

## Install and update on Mac

The Homebrew cask supports Apple Silicon Macs running macOS 12 Monterey or later. With [Homebrew](https://brew.sh/) installed, run the following commands and open EWork Odyssey from Applications.

```sh
brew tap awake-ai-lab/tap
brew install --cask ework-odyssey
```

To update, quit EWork Odyssey and run the commands below. The app also has a built-in updater, so name the cask explicitly when upgrading through Homebrew.

```sh
brew update
brew upgrade --cask ework-odyssey
```

If you previously installed the app manually, follow the [migration instructions](docs/sherlock-homebrew.md).

## Follow a quarterly review from question to deck

**Start with the source.** Drag the quarterly workbook from the project's Files panel into the composer and ask which channel brought in the most new orders. In the example conversation, the answer compares organic search, referrals, and paid placements. The Excel and PowerPoint file cards below the answer open in their respective Odyssey editors.

![Conversation showing the original question, a channel-by-channel comparison, and the two deliverable file cards](docs/images/odyssey-conversation.webp)

**Check the denominator.** Orders rose from 800 to 960. Organic search went from 320 to 440, accounting for 120 of the 160 additional orders. That is the **75% share of new orders** cited in the deck. Open the worksheet to inspect those figures side by side, or reference the current sheet in the conversation to ask a follow-up.

![Workbook showing quarterly orders, net growth, and each channel's contribution, with the sheet-aware conversation alongside it](docs/images/odyssey-spreadsheet.webp)

**Present the finding.** Choose “Open in Presentation” on the PowerPoint card to edit the deck shown at the top. Select the slide you plan to present and reference it in the conversation when asking for speaker notes. At the next review you can revisit the original question in the project conversation or find the collected deliverables in the knowledge library.

## Local development

Run `npm ci` after cloning. Follow the [local test build guide](docs/sherlock-local-test-runbook.md) to build and launch the macOS client. The source is available under the [MIT License](LICENSE). The client integrates [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). Third-party components retain their own licenses.
