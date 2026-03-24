const express = require("express");
const fs = require("fs");
const cors = require("cors");
const bodyParser = require("body-parser");
const nodemailer = require("nodemailer");
const { Server } = require("socket.io");
const http = require("http");
const axios = require("axios");
const mongoose = require("mongoose");
require("dotenv").config();

const PORT = 5000;
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

// MongoDB Connection
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log("✅ MongoDB connected successfully"))
  .catch((error) => console.error("❌ MongoDB connection error:", error));

app.use(cors());
app.use(bodyParser.json());
app.use(express.static(__dirname));

// Routes
const authRoutes = require("./routes/auth");
const Order = require("./models/Order");
app.use("/api/auth", authRoutes);

const ORDERS_FILE = "orders.json";
const ADMIN_EMAIL = "iyonicorp@gmail.com"; // Change this to your email

// Nodemailer transporter setup (configure SMTP settings)
const transporter = nodemailer.createTransport({
    service: "gmail", // Change to your email provider (Outlook, Yahoo, etc.)
    auth: {
        user: "iyonicorp@gmail.com", // Replace with your email
        pass: "dikfirjarvijwskx", // Replace with your email password or App Password
    },
});

// Function to send order email to admin
const sendOrderEmail = (order) => {
    const itemsList = order.cart
        .map(item => `${item.productName} x${item.quantity} - $${(item.price * item.quantity).toFixed(2)}`)
        .join("\n");

    const mailOptions = {
        from: "iyonicorp@gmail.com", // Sender email
        to: ADMIN_EMAIL, // Admin email
        subject: `🛒 New Order Received - ${order.fullName}`,
        text: `
        📅 Order Date: ${new Date(order.orderDate).toLocaleString()}
        
        👤 Customer Details:
        Name: ${order.fullName}
        Email: ${order.email}
        Phone: ${order.phone}
        Address: ${order.address}
        
        💳 Payment Method: ${order.paymentMethod}
        
        🛍 Items Ordered:
        ${itemsList}
        
        💰 Total Amount: $${order.totalAmount.toFixed(2)}
        `,
    };

    transporter.sendMail(mailOptions, (error, info) => {
        if (error) {
            console.error("❌ Error sending email:", error);
        } else {
            console.log("📩 Order email sent:", info.response);
        }
    });
};

// Save Order to MongoDB & Send Email
app.post("/api/orders", async (req, res) => {
    try {
        const newOrderData = req.body;
        const newOrder = new Order(newOrderData);
        await newOrder.save();

        // Send email notification to admin
        sendOrderEmail(newOrder);

        // Notify admin via Socket.io
        io.emit("newOrder", newOrder);

        res.json({ success: true, message: "Order placed successfully!", order: newOrder });
    } catch (error) {
        console.error("❌ Error saving order:", error);
        res.status(500).json({ success: false, message: "Failed to place order" });
    }
});

// Get All Orders from MongoDB
app.get("/api/orders", async (req, res) => {
    try {
        const orders = await Order.find().sort({ orderDate: -1 });
        res.json(orders);
    } catch (error) {
        console.error("❌ Error fetching orders:", error);
        res.status(500).json({ success: false, message: "Failed to fetch orders" });
    }
});

// Get Paystack Public Key
app.get("/api/paystack/public-key", (req, res) => {
    res.json({ publicKey: process.env.PAYSTACK_PUBLIC_KEY });
});

// Initialize Paystack Payment
app.post("/api/paystack/initialize", async (req, res) => {
    try {
        const { email, amount, metadata } = req.body;

        if (!email || !amount) {
            return res.status(400).json({ error: "Email and amount are required" });
        }

        const response = await axios.post(
            "https://api.paystack.co/transaction/initialize",
            {
                email: email,
                amount: Math.round(amount * 100),
                metadata: metadata || {}
            },
            {
                headers: {
                    Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
                    "Content-Type": "application/json"
                }
            }
        );

        res.json({
            success: true,
            data: response.data.data
        });
    } catch (error) {
        console.error("Paystack initialization error:", error.response?.data || error.message);
        res.status(500).json({
            error: "Failed to initialize payment",
            details: error.response?.data || error.message
        });
    }
});

// Verify Paystack Payment (for frontend integration)
app.get("/api/verify-payment", async (req, res) => {
    try {
        const { reference } = req.query;
        if (!reference) {
            return res.status(400).json({ status: false, message: "Reference is required" });
        }

        const response = await axios.get(
            `https://api.paystack.co/transaction/verify/${reference}`,
            {
                headers: {
                    Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`
                }
            }
        );

        const paymentData = response.data.data;
        res.json({
            status: paymentData.status === 'success',
            message: paymentData.status === 'success' ? 'Payment verified' : 'Payment failed',
            amount: paymentData.amount,
            reference: paymentData.reference,
            customer: {
                email: paymentData.customer.email,
                name: paymentData.customer.name
            }
        });
    } catch (error) {
        console.error("Paystack verification error:", error.response?.data || error.message);
        res.status(500).json({
            status: false,
            message: "Failed to verify payment",
            details: error.response?.data || error.message
        });
    }
});

// Verify Paystack Payment (original endpoint)
app.get("/api/paystack/verify/:reference", async (req, res) => {
    try {
        const { reference } = req.params;

        const response = await axios.get(
            `https://api.paystack.co/transaction/verify/${reference}`,
            {
                headers: {
                    Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`
                }
            }
        );

        res.json({
            success: true,
            data: response.data.data
        });
    } catch (error) {
        console.error("Paystack verification error:", error.response?.data || error.message);
        res.status(500).json({
            error: "Failed to verify payment",
            details: error.response?.data || error.message
        });
    }
});

server.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
});
