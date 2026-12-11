# Publish Frost Forts to Netlify

1. Extract this archive. Keep these files at the root of a new Git repository and push it to your Git provider. Connect the repository to Netlify with Import an existing project. The included netlify.toml selects Node.js 24, publishes public/, and bundles the WebSocket server for /play.
2. Verify your Netlify team has Netlify Server access. Use the source project above with Git, or use Netlify CLI 27.17.0 or later from the extracted folder. With Node.js 24 and Netlify CLI installed, run npm ci, then netlify deploy to create a draft URL. Use netlify deploy --prod after verifying the draft.
3. On the deployed site, open /arctic/ on the TV, scan its QR with eight phones, start a round, and verify that all controllers can aim and fire. Keep the TV and phones on the same site URL during this check.

The archive contains source for the Node.js server and the published frontend. Uploading only public/ through Netlify Drop deploys the frontend. Use the Git or CLI flow for multiplayer.

The room server keeps matches in one instance's memory. A player can resume an active seat after a brief disconnection if the instance is still running. If Netlify replaces the instance or a deploy restarts it, the TV gets a new QR code and starts a fresh room.

[Netlify Server setup](https://docs.netlify.com/build/server/get-started/) · [WebSocket limits](https://docs.netlify.com/build/server/limits/#request-duration)
