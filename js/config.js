/* Wealth Trader Journal — settings. This is the only file you normally need to edit. */
window.WT_CONFIG = {
  brand: 'Wealth Trader',
  tagline: 'Good investment leads to bright future',

  /* The Google Sheet the dashboard reads.
     Sharing must stay on "Anyone with the link can view".
     sheetId is the long code in the sheet's address; gid is the number after "gid=" for each tab;
     name is the tab's exact name in the sheet (used if the gid ever changes). */
  sheetId: '1FIBYfaAv2D77EMgWPuZPbXI2hLJ1xx4T',
  tabs: {
    indian: { gid: '939255526', name: 'Indian market', label: 'Indian Market', must: ['date', 'profit'] },
    vwap: { gid: '50412559', name: 'VWAP', label: 'VWAP', must: ['date', 'entryprice'] }
  },

  /* How often the page re-reads the sheet while it is open, in seconds. */
  refreshSeconds: 60,

  /* Sample trades are switched off: an empty sheet shows an empty dashboard.
     Set this to true to see example data while the sheet has no rows. */
  sampleWhenEmpty: false,

  /* What the Profit / Loss / Total columns of the "Indian market" tab hold.
     'points' = index or premium points; rupees are worked out as points x Lot Size x No. of Lots.
     'inr'    = rupee amounts typed directly. */
  indianResultIn: 'points',

  /* How to read dates typed as numbers, e.g. 05/06/2026.
     'auto' = work it out from the sheet (falls back to day first), 'dmy' = day first, 'mdy' = month first. */
  dateOrder: 'auto',

  /* Sign-in accounts. Passwords are not stored here, only a fingerprint (hash) of them.
     To add a user or change a password, open tools/password.html in the browser,
     type the username and new password, and paste the line it gives you below. */
  users: [
    { username: 'wealthtrader', hash: 'fb6a25e0b51c6099deb3f1d588d42c1a822cb5deba8399112aa7416298bba7bd' }
  ]
};
