# Teyvat Choices setup

Teyvat Choices is built into Silly Teyvat. You no longer need to import a Quick Reply preset, enable Quick Reply auto-execution, choose an Extras API, or add a Generate choices button.

1. Refresh SillyTavern after installing the updated extension.
2. Open **Extensions → Silly Teyvat**. **Teyvat Choices** is on by default; its switch is under **Settings → Dialogue**.
3. Connect your usual **main Chat Completion API** in **API Connections** and select your normal model. To keep suggestions off the roleplay connection, choose a saved Connection Manager profile under **Choices connection** instead.
4. Open a character or group chat. Three replies are generated automatically for the latest character message and after each completed character response. Read to the final dialogue page to see them.
5. Click the small circular **refresh arrow** above the choices to regenerate them. Click a reply to **send it immediately** and start the character's response. Use **Reply** for freeform text.

Each automatic generation or refresh makes one short request to the main API, or to the chosen Choices connection. Refresh never posts a chat message. Suggested replies are kept in memory and do not become chat messages until you click one. New messages, swipes and chat changes discard stale choices. Requests are cancelled when the feature is turned off or the chat changes. A failed refresh keeps the previous options available and shows a retry message.

On the main API, the suggestion request uses a copy of the main connection settings. It requests non-streaming output, one result, a 240-token limit and no tools. With **Prefer reasoning off for Choices** (on by default) it also asks for no thinking; a DeepSeek model receives `thinking: {type: disabled}`. A model that refuses to run without reasoning is asked again with reasoning on, and is remembered for the rest of the session. Your normal chat generation preferences stay as configured. A Text Completion main API cannot generate choices; choose a Chat Completion API or a Choices connection profile.

The top-right HUD uses white Genshin-style icons while **HUD icons** is on (Settings → Dialogue). The Traveler-head icon opens **Character Management**. The calendar/star icon opens **Extensions**, the comet opens **AI Response Configuration**, the book opens **World Info**, the scroll opens **AI Response Formatting**, the backpack opens **Persona Management**, the landscape opens **Backgrounds**, the compass/star opens **API Connections**, and the gear opens **User Settings**. Existing drawer actions and tooltips are retained. Menu windows open centered inside a gold border and stay within the viewport, with internal scrolling for long settings pages.

## Updating from the older preset

The installed **Teyvat Choices** Quick Reply set has been migrated to an empty compatibility set. Its old generator and copy-to-composer scripts are removed, so they cannot duplicate the integrated automatic requests. Other Quick Reply sets keep their configuration and actions.

For a different installation, delete the old Teyvat Choices set in Quick Reply settings, or import `quick-replies/Teyvat Choices.json` over that set. The included empty set is only for removing those old actions. It is not needed on a fresh installation. Do not enable any old Teyvat generator scripts on AI-message events.

Earlier game data imports turned on SillyTavern's Quick Reply extension. That shows SillyTavern's own **Default** set (**HELP**, **New Chat** and **Match UI to Background**) above the message box when Silly Teyvat is off. To hide those buttons, open **Extensions → Quick Reply** and either untick **Enable Quick Replies** or remove **Default** and the empty **Teyvat Choices** set from **Global Quick Reply Sets**. Imports no longer turn Quick Replies on.

## Turning it off

Switch off **Teyvat Choices** to stop automatic suggestions, and **HUD icons** to restore SillyTavern's own toolbar icons; dialogue pages stay as they are. The **Silly Teyvat** switch in the Paimon menu, or Alt+G, turns off every feature set linked to it. Your API connection, character cards, sprites and other Quick Reply sets remain configured as before.
