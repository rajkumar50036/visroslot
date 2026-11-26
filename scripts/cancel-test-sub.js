const https = require("https");
const keyId = process.env.RAZORPAY_KEY_ID || "";
const keySecret = process.env.RAZORPAY_KEY_SECRET || "";
const auth = "Basic " + Buffer.from(`${keyId}:${keySecret}`).toString("base64");
const req = https.request({
  hostname: "api.razorpay.com",
  path: "/v1/subscriptions/sub_TwDvJ9Sj2pxZkg/cancel",
  method: "POST",
  headers: {
    Authorization: auth,
    "Content-Type": "application/json",
  },
}, (res) => {
  console.log("Cancelled test subscription. Status:", res.statusCode);
});
req.write(JSON.stringify({ cancel_at_cycle_end: 0 }));
req.end();
