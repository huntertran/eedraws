# Express Entry Draws

Track Canadian Express Entry draws and compare your CRS score with historical cutoffs. Data comes from the [IRCC rounds feed](https://www.canada.ca/content/dam/ircc/documents/json/ee_rounds_123_en.json).

[Live site](https://huntertran.github.io/eedraws/)

## Using the dashboard

- **Overview** shows the latest draw across all categories. Use **Categories** to choose which draws appear in your tracker and comparison charts. Use **Add my CRS** to see differences from past cutoffs.
- **Compare** switches between cutoff, invitation and scatter charts. Click a category in the legend to hide it. Date presets and zoom handles apply across charts. Focus the plot and use the left and right arrows to inspect draws. Frequency summaries use the full history.
- **Candidate pool** shows the latest published pool snapshot, changes since the previous snapshot and historical score bands. Navigate the heatmap with the arrow keys. The pool covers all categories. Candidates within a band cannot be ranked individually.
- **Draw history** lets you filter by category and date, search by name, score or draw number, and sort the results. Use `#91a` for an exact draw number. CSV export includes all filtered rows in the selected order.
- **Share** copies a link with category and chart settings or the history filters, including any search text. Your personal score and theme stay local.

Draws with equivalent category names are grouped across version labels and spelling variants. The CSV also contains IRCC's original category names. Category criteria can change. A historical cutoff does not establish eligibility or predict an invitation.

## Running locally

Open `index.html` in a browser or run the following command in the repository root and open [localhost](http://127.0.0.1:8000/).

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

The site uses HTML, CSS, vanilla JavaScript and SVG. GitHub Pages can serve the files directly without a build step or external script dependencies. The standalone early design concepts live in `design/options.html` and use historical sample data.

Score, selected categories, preferred range, theme and the most recent successful IRCC response are saved in browser local storage when available. Remove the score in the score dialog or clear site data to remove all saved settings. When the IRCC request fails, the dashboard labels the saved data or falls back to the historical sample. Use HTTP for local sample loading because browsers may block local JSON requests from file URLs.

## Checks

Run `node tests/data.test.js` with a recent Node.js version.

## License

GNU General Public License v3 — see [LICENSE](LICENSE).
