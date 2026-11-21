# Cash Flow Lab

A Node.js finance workbench for practicing time value of money, fixed-rate bonds, dividend valuation, and return statistics. The app makes each result explainable with the formula, a cash flow timeline, and a what-if view where applicable.

[Deploy on Render](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2FDg-programmer%2FFinancial-Analytics)

## Start locally

Use Node.js 22.12 or newer. Open a terminal in this folder.

```powershell
npm ci
npm run dev
```

Open [http://127.0.0.1:5174](http://127.0.0.1:5174). The app includes three fictional company presets in rupees. Create a company or edit a custom company to save your own bond inputs, dividend assumptions, and return series. Every entered value belongs to a scenario. The app uses these inputs to teach the calculations.

Create `.env` from `.env.example` if needed. Add a Google AI Studio key to `GEMINI_API_KEY` and restart the Node server. `GEMINI_MODEL` defaults to `gemini-3.1-flash-lite`. The Gemini configuration and key stay on the server. The assistant uses the Node calculation and falls back to a formula-based explanation when the key or model is unavailable. [Gemini API key documentation](https://ai.google.dev/gemini-api/docs/api-key)

Click the owl at the lower right to ask Gemini about the current result. Drag the owl or the chat title bar to move it. Use **New chat** in the sidebar to start a fresh conversation, or select an older chat to continue it. Open **⋯** beside a chat to rename, pin, unpin, or delete it. Pinned chats appear first. Conversations are stored separately for each calculator and issuer in the current browser tab.

Use **Dark mode** in the site header or the theme icon in the chat header. Both controls update the same theme, and the browser remembers your choice.

## A one-minute demo

1. Open **Bonds** and select **Meridian Consumer**. The five-year bond pays 8% on ₹1,000 face value. Its coupon and YTM are both 8%, so its price is ₹1,000.
2. Set YTM to 10%. The price falls to about **₹922.78**. The promised cash flows stay the same. The higher discount rate makes them worth less today.
3. Pick **Solve YTM** and enter ₹922.78 as the price. The model recovers approximately **10%**. Save the scenario and ask the tutor why the higher yield lowered the price.
4. Open **Power BI** in the app. Download and extract the report project (or open `power-bi/Cash Flow Lab.pbip` directly), then select **Home → Refresh** in Power BI Desktop to pull your saved runs from Node.

## Formulas and inputs

Below each chart, **How the calculation works** explains the equation, defines its symbols, and connects it to the values you entered.

| Tool | What it does | Conventions |
| --- | --- | --- |
| Time Value | Solve for PV, FV, PMT, annual I/Y, or number of periods. | Cash in is positive and cash out is negative. I/Y is a nominal annual percent. N counts total payment periods. PMT can be at the start or end of each period. |
| Bonds | Price a fixed-rate bond from YTM or recover YTM from its price. Inspect the coupon timeline, duration, and yield sensitivity. | Regular coupon periods with valuation on a coupon date. Divide the annual coupon rate and nominal YTM by payments per year. The final payment includes face value. |
| Equity | Estimate value per share using the Gordon dividend growth model. | Enter the last dividend per share. The next dividend equals the last dividend times one plus growth. Required return must exceed growth. |
| Returns | Calculate average return, sample standard deviation, and compounded return from a list of period returns. | Enter percentages for equally spaced periods. Annualized volatility uses the square root of periods per year. |

[CFA Institute time value of money](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/time-value-money) · [Bond prices and yields](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/fixed-income-bond-valuation-prices-and-yields) · [Equity valuation](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/equity-valuation-concepts-and-basic-tools) · [Rates and returns](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/rates-and-returns)

## Where to change things

- **Company presets and currencies** are in `server/catalog.js`. Custom companies and scenario history are written to `data-local/workspace.json`.
- **Calculations** live in `shared/finance.js`. The server computes each returned number and the plot series from the same inputs.
- **Routes and Gemini behavior** live in `server/app.js` and `server/assistant.js`.
- **Power BI export** is `/api/reports/scenarios.csv`. Columns are defined in `server/reports.js`. Run `npm run report:build` to regenerate the editable report and its ZIP.
- **React and the Three.js view** live in `src/`. The chart uses the calculation response from Node and the app provides a table view of the same points.

## How Power BI updates

The **Save scenario** button adds an immutable calculation snapshot to the reporting dataset. The next **Refresh** in Power BI Desktop loads the saved values. The included report has offline examples for exploring its visuals before you save a scenario. Use **Transform data → Edit parameters** in Power BI if your backend runs on a different URL.

If Power BI Desktop says that the project uses the PBIR format, use a current Desktop release or enable **Store reports using enhanced metadata format (PBIR)** under **File → Options and settings → Options → Preview features** and restart Desktop.

For a hosted Power BI report, supply `POWER_BI_EMBED_URL` only after publishing shareable data through Power BI. The public embed’s refresh schedule is governed by Power BI. Keep the local Node server running while refreshing the report on your computer. [Power Query Web connector](https://learn.microsoft.com/power-query/connectors/web/web) · [Power BI Publish to web](https://learn.microsoft.com/en-us/power-bi/collaborate-share/service-publish-to-web)

## Host a free demo on Render

Open the deployment link at the top of this README, sign in to Render, review the **Free** service, and deploy it. You can also use **New → Blueprint** in the Render Dashboard and connect the `main` branch of `Dg-programmer/Financial-Analytics`. The root [render.yaml](render.yaml) sets the Node version, build and start commands, public host binding, and `/api/health` check. Render sets `PORT`. Express serves the built React frontend and API together on the resulting `onrender.com` URL. [Render Blueprints](https://render.com/docs/infrastructure-as-code)

For a public portfolio demo, leave `GEMINI_API_KEY` unset so visitors use local explanations without consuming your Gemini quota. Use fictional inputs because the hosted workspace is shared. Download a scenario CSV for any results you want to keep. Render Free sleeps after 15 idle minutes, may take about a minute to wake, and clears locally saved scenarios and issuers when it sleeps, restarts, or redeploys. [Render Free limits](https://render.com/docs/free)

To refresh Power BI Desktop from the hosted demo, open the app URL to wake it and set the report's `ScenarioApiBaseUrl` parameter to that URL before refreshing.

## Verify and build

```powershell
npm test
npm run build
npm start
```

With the app running, use `npm run smoke` for an end-to-end API check. It creates a sample QA company and a saved run. For an isolated check, run the server with `LAB_DATA_DIR=data-local/qa` first. In production mode, Node serves both the built frontend and API from the same address. The default host is local loopback. Use `HOST=0.0.0.0` on a hosted service and use that service's private environment settings for your key.
