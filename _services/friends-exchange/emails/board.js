// The Loops workflow uses string event properties, not raw HTML from the board.
// Generate its LMX from the same row limits as the delivery code.
import { boardUrl, tableRows } from "../convex/dealEmail.js";

function table() {
  const fields = ["offer", "value", "asking", "expires"];
  const rows = [];
  for (let i = 0; i <= tableRows; i++) {
    const cells = fields.map((field, col) => {
      const value = "{event." + field + (i || "Header") + "}";
      const label = i > 1 && i < tableRows ? `<Strong>{event.section${i}}</Strong>` : "";
      const content = !i ? `<Strong>${value}</Strong>`
        : col === 0 ? `${label}<Link href="{event.${field}Url${i}}" notrack="true">${value}</Link>`
        : field === "asking" ? `<Strong>${value}</Strong>`
        : `<Text textColor="#515b6d">${value}</Text>`;
      return `  <ColumnItem><Paragraph align="${col ? "right" : "left"}" fontSize="${i ? 13 : 12}" lineHeight="${i ? 175 : 235}">${content}</Paragraph></ColumnItem>`;
    });
    const shade = !i ? ' blockColor="#edf1f8"' : '';
    rows.push(`<Columns widths="35,21,22,22" gap="12" stackOnMobile="false" verticalAlignment="middle" paddingLeft="6" paddingRight="6"${shade}>
${cells.join("\n")}
</Columns>`);
  }
  return rows.join("\n");
}

export const lmx = `<Style themeId="cmwobfa0a02so012qf2aycngy" backgroundColor="#f5f7fb" backgroundYPadding="16" bodyColor="#ffffff" bodyXPadding="12" bodyYPadding="20" textBaseColor="#202329" textLinkColor="#2349ce" heading1Color="#202329" />
<Columns widths="52,48" gap="12" stackOnMobile="false" paddingBottom="12" verticalAlignment="middle">
  <ColumnItem><Paragraph fontSize="15"><Strong>Tradeington City</Strong></Paragraph></ColumnItem>
  <ColumnItem><Paragraph fontSize="14" align="right"><Link href="{event.link}" notrack="true"><Strong>{event.button}</Strong></Link></Paragraph></ColumnItem>
</Columns>
<H1 fontSize="21" lineHeight="130" paddingBottom="16">{event.heading}</H1>
${table()}
<Divider width="100" color="#d6dce6" />
<Paragraph fontSize="13"><Link href="${boardUrl}edit/notifications" notrack="true">Email preferences</Link></Paragraph>`;
