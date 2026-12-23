# node-red-contrib-pinheat

Check where a business ranks on Google Maps from a Node-RED flow. [PinHeat](https://pinheat.com) runs the same Google
Maps search from a grid of points around the business, the way customers nearby see it, and returns the rank at every
point, the share of points in the top 3 and the competitors that win instead.

Use it for weekly rank logs, client reports or alerts when a business drops out of the top 3.

## Install

In the Node-RED editor, open **Manage palette → Install** and search for `node-red-contrib-pinheat`. Or from your
Node-RED folder:

```
npm install node-red-contrib-pinheat
```

Needs Node-RED 4 or later and Node.js 20 or later.

## Setup

1. Create a PinHeat account. New accounts get free points to try a scan; more are on the
   [pricing page](https://pinheat.com/pricing), with no subscription.
2. Create an API key on the [API page](https://pinheat.com/dashboard/api) of the dashboard.
3. Drop a **pinheat scan** node in a flow, add a PinHeat account and paste the key.

## The node

**pinheat scan** has two operations.

**Run a scan** finds the business, runs a geo-grid scan and waits for the results (1 to 5 minutes). Set the business,
country and keyword on the node, or pass `msg.business`, `msg.country` and `msg.keyword`. The grid size and spacing are
node settings. A scan costs one point per grid point: 9 for 3 x 3, 25 for 5 x 5, 49 for 7 x 7, 81 for 9 x 9.

If several businesses match the name, nothing is spent: the node reports an error, which a **catch** node receives,
with the matches in `msg.matches`. Send the message again with `msg.cid` set to the right one. A chain needs its
street in the name.

**Get a scan** reads a finished scan from `msg.scanId` (or `msg.payload`): its id, or its `pinheat.com/s/` link. It is
free and needs no account.

Both put the scan in `msg.payload`:

| Property | What it is |
| --- | --- |
| `found`, `points` | Grid points where the business shows up, out of all points |
| `inTop3`, `top3SharePct` | Points where it ranks 1 to 3, and their share |
| `averageRankWhereFound` | Average rank over the points where it shows up |
| `competitors` | The 5 businesses that rank in the top 3 most often, with their average rank |
| `ranks` | The rank at every point, rows north to south; `null` means not in the top 100 there |
| `report` | A heatmap link anyone can open |
| `pointsSpent` | Points the scan cost (Run only) |

## Example

**Import → Examples → node-red-contrib-pinheat → Weekly rank check** adds a flow that scans one business every Monday
morning and shows the result in the debug sidebar.

To try the node without spending points, use **Get a scan** on `0c9127aaaa7c5dc9`, a public 3 x 3 scan. To try one
scan in the browser first, there is a [free local rank checker](https://pinheat.com/free-google-maps-rank-checker)
with no signup.

## Good to know

- The node talks only to `https://pinheat.com/api/v1`, with your key in the `Authorization` header.
- Business lookups are free and capped at 300 a day per account.
- When PinHeat refuses a request (wrong key, not enough points), the node fails with PinHeat's own one-line reason.

Full guide: [pinheat.com/docs/node-red](https://pinheat.com/docs/node-red). REST API: [pinheat.com/docs/api](https://pinheat.com/docs/api)

## Support

Signed in to PinHeat, open a request under [Dashboard → Support](https://pinheat.com/dashboard/support), or email
support@pinheat.com. Bugs in the node itself: [GitHub issues](https://github.com/pinheat/node-red-contrib-pinheat/issues).

## About PinHeat

PinHeat is a Google Maps rank tracker (geo-grid) for agencies and local businesses: https://pinheat.com

- **White-label reports on every account, the free one included.** Your agency's name and logo go on the PDF and PNG of
  any scan and on the live page your client opens, in place of PinHeat's. That page's address stays pinheat.com.
  [White-label reports](https://pinheat.com/white-label-reports)
- **One-time packs, no subscription.** From $9 for 2,000 points, and points never expire. A 7×7 scan costs $0.14 to
  $0.22, depending on the pack. [Pricing](https://pinheat.com/pricing)
- **The same features on every pack:** grids from 3×3 to 15×15, ranks checked to #100, scheduled scans, CSV export,
  share links, API and MCP server.
- **Prospects:** up to 100 businesses in an area, with what each listing lacks, such as a website or reviews.
- **AI answers:** whether ChatGPT, Gemini and Google AI Mode name the business.
- **Free check without signup:** a 3×3 grid, 3 a day. [Free rank checker](https://pinheat.com/free-google-maps-rank-checker)

## License

MIT
