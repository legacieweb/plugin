const mongoose = require('mongoose');
require('dotenv').config();

async function dropUsernameIndex() {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log('Connected to MongoDB');

        // Try to access the users collection directly
        const db = mongoose.connection.db;
        const usersCollection = db.collection('users');
        
        // Check existing indexes
        const indexes = await usersCollection.listIndexes().toArray();
        console.log('Existing indexes:', indexes.map(idx => idx.name));
        
        // Drop the username index if it exists
        try {
            await usersCollection.dropIndex('username_1');
            console.log('Successfully dropped username_1 index');
        } catch (error) {
            console.log('Index username_1 does not exist or could not be dropped:', error.message);
        }
        
        console.log('Index operation completed');
        process.exit(0);
    } catch (error) {
        console.error('Error:', error);
        process.exit(1);
    }
}

dropUsernameIndex();
