const mongoose = require('mongoose');
const colors = require('colors')
const db = async () => {
    try {
        mongoose.set('strictQuery', false)
        const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
        if (!uri) {
            console.log(`${'MONGODB_URI or MONGO_URI is missing'}`.bgRed);
            return;
        }
        await mongoose.connect(uri)
        console.log(`${'Db Connected'}`.bgCyan.white)
    } catch (error) {
        console.log(`${'DB Connection Error'}`.bgRed);
        console.error("[Developer] MongoDB connection failed:", error);
    }
}

module.exports = {db}