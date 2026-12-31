// Public OAuth client and API deployment identifiers -- no secrets.
window.MY_DAY_CONFIG = Object.freeze({
  clientId: '112419278871-fp27pc02bbde2ae27ppl77n9uofm57e9.apps.googleusercontent.com',
  deploymentId: 'AKfycbwiyqKlgDwXGj-JZmM26HCzs2-qc7s-yNJQqj7uPQrM7btbKu5-QaoLc4Pkds8bFum_pA',
  // Owner-protected HTTPS pages. A button stays disabled until the address is filled in and verified.
  services: Object.freeze({
    trainer: Object.freeze({ url: 'https://pronto-trainer-production.up.railway.app/', verified: true }),
    call: Object.freeze({ url: '', verified: false }),
    translator: Object.freeze({ url: '', verified: false }),
    approval: Object.freeze({ url: '', verified: false })
  })
});

