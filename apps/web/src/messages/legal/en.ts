import { site } from '../../site.config';

export interface LegalPage {
  slug: string;
  title: string;
  description: string;
  lastUpdated: string;
  introduction: string;
  sections: {
    id: string;
    title: string;
    paragraphs: string[];
    links?: { label: string; href: string }[];
  }[];
}

const termsUpdated = '2026-11-16';
const privacyUpdated = '2026-11-16';
const refundUpdated = '2026-11-16';

export const legalPages = {
  terms: {
    slug: 'terms',
    title: 'Terms of Service',
    description: `Terms for using ${site.name}'s browser based statement tool, including its limits, result review and future purchases.`,
    lastUpdated: termsUpdated,
    introduction: `These terms apply when you use ${site.name}. By using the site, you agree to these terms.`,
    sections: [
      {
        id: 'operator', title: 'Who operates the site',
        paragraphs: [`${site.operator}. Contact: ${site.supportEmail}.`],
      },
      {
        id: 'service', title: 'What the tool does today',
        paragraphs: [
          `${site.name} currently offers a bank statement PDF tool. It reads PDFs with selectable text, lets you review and edit extracted transactions and columns, and exports Excel or CSV files. Scans without a text layer are not supported; OCR is not included.`,
          'Files are processed in your browser. The application does not upload your files, file names or values extracted from them to our servers or anyone else. No account or login is required.',
          'All currently available features are free. Free exports include the first statement page. Paid features, including exporting every page and masking account and contact details, are not available yet.',
          'The sample statement is fictional. Its identities, account details and transactions are synthetic.',
        ],
      },
      {
        id: 'review', title: 'Review every result',
        paragraphs: [
          'The parser can be wrong. Dates, descriptions, amounts, transaction directions and column detection may contain errors or omissions. A balance match checks arithmetic; it does not prove that the statement was read correctly.',
          'Review the preview and every export against the original statement before using or sharing the results. You are responsible for deciding whether the output is suitable for your purpose.',
          'The tool is provided as is, without a warranty of accuracy, completeness or suitability. It is not accounting, tax or legal advice.',
        ],
      },
      {
        id: 'use', title: 'Use files you have permission to process',
        paragraphs: ['Only process files you are entitled to use. Do not use the site for unlawful activity or to interfere with the site or other visitors.'],
      },
      {
        id: 'privacy', title: 'Local data and privacy',
        paragraphs: ['Reset clears the workspace and attempts to remove its temporary file copies. The next time you open this site in the same browser, it tries to remove temporary files left by a crash, reload or closed tab; some browsers or storage problems can delay this until a later visit. Closing a tab does not guarantee immediate deletion. The Privacy Policy explains manual clearing, hosting request data and support messages.'],
        links: [{ label: 'Read the Privacy Policy', href: '/privacy/' }],
      },
      {
        id: 'purchases', title: 'Future purchases and refunds',
        paragraphs: [
          `There is no checkout today. When paid features launch, a third party merchant of record will handle purchases, payments and tax. ${site.name} will not receive or store card details.`,
          `Refunds can be requested within ${site.legal.refundDays} days of purchase. The Refund Policy explains how to request one. Until paid features launch, there is nothing to refund.`,
        ],
        links: [{ label: 'Read the Refund Policy', href: '/refund/' }],
      },
      {
        id: 'changes', title: 'Changes and questions',
        paragraphs: [`We may change the tool or these terms as the product develops. Changes will appear on this page with an updated date. For questions, email ${site.supportEmail}.`],
      },
    ],
  },
  privacy: {
    slug: 'privacy',
    title: 'Privacy Policy',
    description: `How ${site.name} processes files locally, uses browser storage and handles hosting request data and support email.`,
    lastUpdated: privacyUpdated,
    introduction: `${site.operator}. This policy explains what happens to your data when you use the site. Contact: ${site.supportEmail}.`,
    sections: [
      {
        id: 'files', title: 'Your files stay on your device',
        paragraphs: [
          'Your selected PDF is read and processed in your browser. Processing runs in a worker, separate from the page. The application does not send file bytes, file names, extracted statement values or edited results to our servers or anyone else. Exports are generated locally and downloaded to your device.',
          'The site downloads its program resources and the fictional sample statement to prepare the workspace. After the first successful statement read, it downloads the Excel export module before showing the ready preview. These downloads do not upload your own files. No account or login is required.',
        ],
      },
      {
        id: 'storage', title: 'What your browser stores and why',
        paragraphs: [
          'To make the workspace work, the tool temporarily stores your selected PDF, extracted statement data, column settings and generated exports on your device. Where supported, temporary file bytes use the browser\'s origin private file system (OPFS), in a separate directory for each page session, under random identifiers rather than original file names. Each session also stores a timestamp that is refreshed while the page is active. If that storage is unavailable, startup cleanup fails or a write fails, the tool uses page memory instead.',
          'File name references, the displayed preview, editing options and undo history are kept in page memory. There is no saved account or workspace history to restore on a later visit.',
          'The application sets no cookies and uses no IndexedDB. When paid access is configured, localStorage holds a randomly generated install ID and a signed licence token. The install ID binds the licence to this browser without fingerprinting. The token contains a licence ID, permitted features, this install ID, issuance time, token expiry and pass expiry. It lets the browser verify paid access offline until token expiry. These values persist across visits until you remove the licence, clear site data or the browser removes them; expired or rejected tokens are removed when checked. No licence storage is read or created while paid access is unconfigured.',
          'After you start checkout, sessionStorage in the original workspace tab and a copy in the checkout tab hold only the checkout ID, its creation time and the initiating install ID. This receipt lets either tab check payment on return without reading a code from the URL. A receipt for a different install is discarded. Each copy is removed after successful redemption or an observed licence removal; expired receipts are discarded when checked, and the browser normally clears sessionStorage when the tab session ends. Browser session restoration can retain it until the next check. Licence codes and human check tokens are kept only in page memory during entry and submission. Files, file names, statement values, editing options and pending file action details are never stored in licence storage. While an unlock is pending, sessionStorage holds only a yes or no marker so a reloaded page can explain that the action was lost. The marker is cleared when you close the panel or complete the action.',
          'The site remembers the language you choose in this browser and stores your choice only on your device.',
        ],
      },
      {
        id: 'offline', title: 'Offline use',
        paragraphs: ['The site keeps its own page code on this device so tools you’ve opened work without a connection. It never saves your file contents for offline use. Clearing site data removes the saved code.'],
      },
      {
        id: 'clearing', title: 'How to clear local data',
        paragraphs: [
          'Use Choose another PDF, or Cancel reading while parsing, to clear the preview, edits and undo history and remove temporary file copies where browser storage allows.',
          'When you next open this site in the same browser, it tries to remove temporary files left by a crash, reload or closed tab; some browsers or storage problems can delay this until a later visit.',
          `To clear everything stored by the site, close all ${site.name} tabs and use your browser's privacy or site settings to clear site data for ${new URL(site.url).hostname} and cached site files, which also removes your saved licence access.`,
          'Downloaded exports remain separate files on your device, so delete those yourself if you no longer need them.',
        ],
      },
      {
        id: 'removing-licence', title: 'Remove saved licence access',
        paragraphs: [
          'Manage licence in the header offers Remove from this browser. This removes the locally stored licence token, install ID and checkout receipt, and disables paid access here. It does not refund a purchase, revoke the licence on the server or delete workspace files. Other open tabs clear access when they receive the browser storage update. Clearing site data also removes the stored licence; you will need your code to activate it again.',
        ],
      },
      {
        id: 'analytics', title: 'Usage counts',
        paragraphs: [
          'We count how the site is used, without identifying you. When a page opens, and when a tool takes in files, finishes, fails or hands you a download, your browser sends one short message. It holds the name of the event, the tool and action, the page path, the site that linked you here, and whether the device is a phone or a computer. Our host adds the country the request came from.',
          'The message never includes file names, file contents, file sizes or anything read from your files. We set no cookie and keep no identifier, so the counts cannot be joined into a record of what you did.',
          'If your browser sends Global Privacy Control or Do Not Track, nothing is sent. The counts are stored with Cloudflare.',
        ],
      },
      {
        id: 'hosting', title: 'Hosting and standard request data',
        paragraphs: ['The site is served through Cloudflare. Cloudflare processes standard request data, including your IP address and user agent, to deliver and protect the site. Local file processing does not prevent this normal request handling when your browser loads the site and its resources.'],
      },
      {
        id: 'support', title: 'When you email support',
        paragraphs: [`Email sent to ${site.supportEmail} is received by the operator and used only to answer it. Your message and the return email address are available to the operator for that reply. Avoid attaching a real bank statement or other sensitive files.`],
      },
      {
        id: 'payments', title: 'Licences and future payments',
        paragraphs: [
          `Paid features and purchases are not available in the current unconfigured preview. With paid access unconfigured, the application makes no licence, checkout or human check requests. When enabled, checkout sends only the selected pass SKU, random install ID and human check token to the licence gateway. Redemption sends your entered code or the tab's checkout receipt with the install ID. Renewal sends the signed licence token and install ID. No file information is included. Licence requests wait while files are being processed.`,
          'The human check loads Cloudflare Turnstile only after you choose to pay. Cloudflare receives the browser and request information needed to operate that check. The gateway verifies the result with Cloudflare. The hosted checkout opens in a separate tab so your original workspace and pending action stay in memory. When checkout returns to the site, that tab can redeem its receipt and the original workspace receives the verified access through a browser storage update; you can also return directly to the original workspace to check payment. Closing or reloading the workspace loses that action and its editing history. An authorised checkout receipt can restore access, but never automatically opens files or restarts file processing after a reload.',
          'The gateway stores pending checkout IDs, SKUs, initiating install IDs and timestamps; provider event, order and customer references; licence IDs, code digests, permitted features and validity; bound install IDs, binding times and device replacement history. Raw codes, file information, email and raw IP addresses are not stored by the gateway. Its transient rate limits use a daily rotating keyed digest of the trusted request IP. Removing a licence from this browser does not erase gateway records. Server retention and purchase handling must be reviewed before paid launch.',
          `When paid features launch, a third party merchant of record will process payment and tax. ${site.name} will not receive or store card details. A real payment provider and owner approved pricing are not configured today. This policy will be reviewed before paid launch.`,
        ],
      },
      {
        id: 'updates', title: 'Policy updates and contact',
        paragraphs: [`Changes will appear here with an updated date. For privacy questions, email ${site.supportEmail}.`],
      },
    ],
  },
  refund: {
    slug: 'refund',
    title: 'Refund Policy',
    description: `${site.name}'s refund policy for the current preview. Paid checkout is unavailable; refund terms will be published before purchases become available.`,
    lastUpdated: refundUpdated,
    introduction: `${site.operator}. For refund questions, contact ${site.supportEmail}.`,
    sections: [
      {
        id: 'today', title: 'Nothing to refund today',
        paragraphs: ['All currently available features are free. Paid features and checkout are not available yet, so there are no purchases to refund today.'],
      },
      {
        id: 'request', title: 'Refunds when paid features launch',
        paragraphs: [
          `Refunds can be requested within ${site.legal.refundDays} days of purchase.`,
          `Email ${site.supportEmail} with the email address used for the order or your licence code so the purchase can be identified. Do not send card details.`,
          'Refunds go back to the original payment method through the payment provider. We do not promise a fixed processing time; timing depends on the payment provider and your bank.',
        ],
      },
      {
        id: 'provider', title: 'Who handles payment',
        paragraphs: [`A third party merchant of record will handle purchases, payment and tax when paid features launch. ${site.name} will not receive or store card details.`],
      },
      {
        id: 'rights', title: 'Your rights and policy updates',
        paragraphs: ['This policy does not limit any refund rights you have under applicable consumer law. Changes to this policy will be published here with an updated date.'],
      },
    ],
  },
} satisfies Record<string, LegalPage>;
