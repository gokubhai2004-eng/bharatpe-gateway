const express = require('express');
const axios = require('axios');

const app = express();
app.use(express.json());

// CORS Enable karein taaki pay.html browser se API call kar sake
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(200);
    next();
});

// BHARATPE MERCHANT CREDENTIALS & UPI CONFIG
const BHARATPE_CONFIG = {
    merchantId: "67978226",
    upiId: "BHARATPE.9K0O0W0A8H734919@unitype",
    merchantName: "Vivek Algundgi",
    token: "e1166dc3665a462997e43c6a6b87154d",
    cookie: "eyJpdiI6ImpWaEg3d004ck5UeWNzcUtrUDM2dFE9PSIsInZhbHVlIjoiZmYxOU9cL1I4d2JFQWdqelVWeHh2UFRERXBxbTVYWSs4U0FwbGNRSHREeGlva2pmSng0dWljNzcwTnpsaTZ5SlwvODhwbFNRR0J4ZXlETTJwb0pjOXVDbFdrUTlqcWI4bnNvMmFWS1A3S0Z0bUthQnlkVjdQTWl6VmFueVE4WDJaNiIsIm1hYyI6IjIzZjhlZDAwMDZiNjY4Mjg4NmZlNzk0YWI3YmYyMjFhYjQzZjJmZmM5YmY0NmQ1YTVkMzRkN2E0ZWYwN2VmNzEifQ=="
};

// 1. Dynamic QR Generate Route (/api/qr?amount=100&note=ORD123)
app.get('/api/qr', (req, res) => {
    const rawAmt = parseFloat(req.query.amount || "100");
    if (isNaN(rawAmt) || rawAmt <= 0) {
        return res.status(400).json({ status: "ERROR", message: "Valid amount required" });
    }

    const amount = rawAmt.toFixed(2);
    const note = req.query.note || ("ORD" + Math.floor(100000 + Math.random() * 900000));
    const upiUrl = `upi://pay?pa=${BHARATPE_CONFIG.upiId}&pn=${encodeURIComponent(BHARATPE_CONFIG.merchantName)}&am=${amount}&cu=INR&tn=${encodeURIComponent(note)}&mc=5411&mode=02`;
    const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&margin=10&data=${encodeURIComponent(upiUrl)}`;

    return res.json({
        status: "CREATED",
        merchant_name: BHARATPE_CONFIG.merchantName,
        upi_id: BHARATPE_CONFIG.upiId,
        amount: amount,
        order_id: note,
        upi_intent: upiUrl,
        qr_image: qrImageUrl
    });
});

// 2. Payment Check Route (/api/check?amount=100)
app.get('/api/check', async (req, res) => {
    const amount = parseFloat(req.query.amount);

    try {
        const now = Date.now();
        const yesterday = now - (24 * 60 * 60 * 1000);

        const bpeUrl = `https://payments-tesseract.bharatpe.in/api/v1/merchant/transactions?module=PAYMENT_QR&merchantId=${BHARATPE_CONFIG.merchantId}&sDate=${yesterday}&eDate=${now}&pageSize=15&pageCount=0&isFromOtDashboard=1`;

        const response = await axios.get(bpeUrl, {
            headers: {
                'token': BHARATPE_CONFIG.token,
                'Cookie': BHARATPE_CONFIG.cookie,
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Accept': 'application/json, text/plain, */*',
                'Referer': 'https://merchant.bharatpe.com/',
                'Origin': 'https://merchant.bharatpe.com'
            },
            timeout: 8000
        });

        const txns = response.data?.data?.transactions || response.data?.transactions || [];

        // SYSTEM 2: OPEN QR SUPPORT (Amount 0 ya absent hone par latest transaction)
        if (!amount || amount === 0 || isNaN(amount)) {
            for (const t of txns) {
                const txnAmount = parseFloat(t.amount || t.txnAmount || 0);
                const statusUpper = String(t.status || t.txnStatus || '').toUpperCase();

                if (txnAmount > 0 && ['SUCCESS', 'COMPLETED', 'SETTLED'].includes(statusUpper)) {
                    return res.json({
                        status: "COMPLETED",
                        recent_received: {
                            amount: txnAmount,
                            utr: t.bankReferenceNo || t.transactionId || t.bankRefNo || 'N/A',
                            payer_name: t.payerName || 'N/A'
                        }
                    });
                }
            }

            return res.json({
                status: "PENDING",
                message: "No recent payments found"
            });
        }

        // SYSTEM 1: FIXED / DECIMAL OFFSET AMOUNT CHECK
        for (const t of txns) {
            const txnAmount = parseFloat(t.amount || t.txnAmount || 0);
            const statusUpper = String(t.status || t.txnStatus || '').toUpperCase();

            if (Math.abs(txnAmount - amount) < 0.01 && ['SUCCESS', 'COMPLETED', 'SETTLED'].includes(statusUpper)) {
                return res.json({
                    status: "COMPLETED",
                    amount: txnAmount,
                    utr: t.bankReferenceNo || t.transactionId || t.bankRefNo || 'N/A',
                    payer_name: t.payerName || 'N/A'
                });
            }
        }

        return res.json({
            status: "PENDING",
            message: "Payment not received yet"
        });

    } catch (error) {
        return res.status(500).json({
            status: "ERROR",
            details: error.response?.data || error.message
        });
    }
});

// 3. Root & /api Healthcheck Endpoint
app.get(['/', '/api'], (req, res) => {
    res.json({
        status: true,
        merchant_name: BHARATPE_CONFIG.merchantName,
        upi_id: BHARATPE_CONFIG.upiId,
        message: "BharatPe Auto-Verify Payment Engine is Running Live!"
    });
});

module.exports = app;
                    
