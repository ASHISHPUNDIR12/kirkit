import 'dotenv/config';

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('Set TEST_DATABASE_URL to a disposable PostgreSQL database before running integration tests.');
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.NODE_ENV = 'test';

// Integration processes must never make live Firebase/Google requests using local credentials.
process.env.FIREBASE_WEB_API_KEY='';
process.env.GOOGLE_CLIENT_ID='';
process.env.GOOGLE_CLIENT_SECRET='';
process.env.GOOGLE_REDIRECT_URI='';
