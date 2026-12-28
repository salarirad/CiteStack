<img src="docs/icon.png" width="96" alt="">

# CiteStack

Citations in Google Docs, free and without a library to manage. Search for a paper or paste a DOI, and the citation goes in at your cursor. Format the whole Doc in any of about 10,900 journal styles, and switch whenever you like.

CiteStack is a Chrome extension plus a small Google script that runs in your own account. There is no CiteStack server and no CiteStack account.

| | |
|---|---|
| ![Options for a citation](docs/options.png) | ![Sidebar](docs/sidebar.png) |

*Screenshots are from the test page.*

## What it does

- **Cite at the cursor.** Option-Command-P (Ctrl+Alt+P on Windows and Linux), type keywords or paste a DOI, press Enter. The journal article is listed first, with its preprint or reprint under it.
- **Set the details.** Page or chapter, "Author (Year)", year only, author only, reference list only, words before and after, or your own text. Shift+Enter when inserting, or click a citation later.
- **Format.** Numbers the citations, builds the reference list and updates both when you change style.
- **Link typed citations.** Reads a manuscript's reference list, matches the citations you typed by hand, and shows you everything before changing it.
- **Sidebar.** The papers in this Doc, search, style and settings.
- **Export** to BibTeX or RIS, **unformat** while editing, and **remove the links** from a copy before you submit it.

## Install

1. Download this repository (**Code > Download ZIP**), unzip it, and keep it somewhere permanent.
2. In Chrome, open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder. The settings page opens.
4. Reload any open Google Doc. You can insert citations now.
5. For formatting, follow the steps on the settings page. You paste a script into a new project at script.google.com and deploy it as a web app that runs as you and that **only you** can open.

Google asks for permission to see, edit, create and delete your Google Docs, because it has no narrower permission for this. It also says the app isn't verified, because it is your own private copy. The code is in [`extension/script/Code.gs`](extension/script/Code.gs), so you can read it first. The script opens only the Doc where you use a CiteStack command.

If another citation extension uses the same shortcut, turn off its Google Docs integration.

### Updating

Replace the files in the same folder, click the reload arrow on `chrome://extensions`, and reload your Docs. Don't remove the extension first, or Chrome forgets your settings. The settings page tells you if the script needs updating too.

## Where things are

Commands are in the **CiteStack** menu in the Doc's menu bar, and under **Extensions > CiteStack**.

| To do this | Use |
|---|---|
| Cite several papers together | Shift+Enter on each one, then Insert |
| Change a citation | Click it, or CiteStack > Edit citations |
| Correct a paper's title, authors or year | Sidebar, Edit next to the paper |
| Choose where the list goes | CiteStack > Put reference list here, then Format |
| Link citations you typed by hand | CiteStack > Link typed citations |
| Make a clean copy for submission | File > Make a copy, then CiteStack > Remove citation links |
| Use a journal's own .csl file | CiteStack > Settings |

## How it works

Each citation is a link such as `https://doi.org/10.1073/pnas.1721165115#cite=...`. The part after `#cite=` holds the DOIs, page numbers and any corrections, so the Doc carries everything and copies of it keep working. Anyone with access to the Doc can decode that part.

## Privacy

- Searches and DOIs go to Crossref, or to doi.org for DOIs from other agencies. Linking typed citations sends reference entries without a DOI to Crossref as search text.
- Styles are downloaded from the Citation Style Language repository on GitHub.
- The Doc's text passes only between the Doc, your own Google script and the extension.
- Papers you have cited and your settings are kept in Chrome on your computer.
- There are no analytics.

## Limits

- Chrome only. Google can change the Docs page at any time and break the shortcut box, the menus or clicking a citation. Citations already in your Docs are not affected.
- Format works through the script, so undo may not reverse it. Use File > Version history.
- Check titles after formatting. Publishers often supply Title Case, which APA doesn't use. CiteStack flags these and can change them, but you need to check names.
- Styles that use footnotes need you to add the footnote first and cite inside it.
- Small capitals are shown as normal text.
- When you go from raised numbers to names, check citations that followed a full stop.
- It can't read citation data from other managers. Link typed citations works from the visible text.
- A paper that is only in the reference list is marked in the text by an invisible character.

## Tests

`tests/run.sh` runs the matching tests and loads the extension in Chromium on a stand-in page with a stand-in Google script. It doesn't touch Google Docs, so try changes in a blank Doc too.

## Licence

[AGPL 3.0 or later](LICENSE). Styles, locales and journal abbreviations have their own licences: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Not affiliated with Google, Crossref or the Citation Style Language project. Google Docs is a trademark of Google LLC.
