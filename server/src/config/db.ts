import mongoose from 'mongoose';

export async function connectDB(uri: string): Promise<void> {
  mongoose.set('strictQuery', true);
  mongoose.connection.on('error', (err) => console.error('MongoDB error:', err.message));
  mongoose.connection.on('disconnected', () => console.warn('⚠️  MongoDB disconnected'));
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  console.log(`✅ MongoDB connected (${mongoose.connection.name})`);
}
