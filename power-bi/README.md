# Cash Flow Lab Power BI report

Extract the entire archive and open `Cash Flow Lab.pbip` in a current version of Power BI Desktop on Windows. The project includes two report pages, its editable semantic model, and twelve embedded illustrative scenarios.

If Desktop asks to enable the enhanced report format, enable **Store reports using enhanced metadata format (PBIR)** under **File → Options and settings → Options → Preview features** and restart Desktop, or use a current Desktop release.

## Reflect changes from the web app

1. Run Cash Flow Lab on `http://127.0.0.1:5174` and save a scenario in the app. Open `http://127.0.0.1:5174/api/reports/scenarios.csv` to confirm that the saved row is present.
2. Open the Power BI project and select **Home → Refresh**. If prompted for Web credentials, choose **Anonymous** for the local endpoint.
3. Check **Data source** on either page. **Saved web app scenarios** means the report imported the current backend rows. **Illustrative samples** means the endpoint returned no usable rows or could not be read.

Power BI imports a copy at refresh time. Save the updated calculation in the web app, then refresh the report to see the change. The ledger shows the result, its unit, and the source currency for each scenario.

Under **Transform data → Edit parameters**, set `ScenarioApiBaseUrl` to the backend origin if your app uses a different local port or a hosted HTTPS address. The report appends `/api/reports/scenarios.csv`. Set the parameter to an empty value to use the embedded sample data offline.

## Power BI Service

For scheduled refresh, publish the report and configure source credentials and refresh on its semantic model. An endpoint reachable only inside your network needs a configured on-premises data gateway on a machine that can reach it. A hosted HTTPS endpoint must be reachable from the service and use supported credentials. Set the source parameter and confirm an on-demand refresh shows saved web app scenarios before enabling a schedule.

[Microsoft Learn: Power BI data refresh](https://learn.microsoft.com/power-bi/connect-data/refresh-data) · [Microsoft Learn: On-premises gateways](https://learn.microsoft.com/power-bi/connect-data/service-gateway-onprem)
