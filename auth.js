const fs = require("fs");
const readline = require("readline");
const { google } = require("googleapis");

// const credentials = require("./credentials.json");

// const { client_id, client_secret, redirect_uris } = credentials;

const credentials = require("./credentials.json");

// 👇 FIX HERE
const { client_id, client_secret, redirect_uris } =
  credentials.installed || credentials.web;

const oAuth2Client = new google.auth.OAuth2(
  client_id,
  client_secret,
  redirect_uris[0]
);

const SCOPES = ["https://www.googleapis.com/auth/gmail.readonly"];

const authUrl = oAuth2Client.generateAuthUrl({
  access_type: "offline",
  scope: SCOPES,
});

console.log("Authorize this app by visiting this URL:\n", authUrl);

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

rl.question("\nEnter the code from that page here: ", (code) => {
  rl.close();
  oAuth2Client.getToken(code, (err, token) => {
    if (err) return console.error("Error retrieving token", err);
    
    console.log("\nYour Token:\n", token);
  });
});