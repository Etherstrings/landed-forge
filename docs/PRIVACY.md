# Landed privacy policy

Landed is a Forge app that runs entirely on Atlassian's Forge platform.

- **What it stores:** rate-change specs, baseline prices and verification evidence for Jira issues, plus app settings. Everything is kept in Forge storage (KVS and Forge secrets) inside your Atlassian site's Forge environment.
- **Personal data:** Landed does not collect or store personal data. It reads issue keys, summaries, descriptions and statuses through the Jira API in order to work, and records the Atlassian account ID of whoever triggered a verification in the evidence ledger.
- **External calls:** Landed only calls the price sources an administrator configures in Landed settings. The built-in sandbox pricing system runs inside the app. Headers for external sources are stored as Forge secrets.
- **Sharing:** no data is sent to the app authors or any third party.
- **Deletion:** uninstalling Landed deletes its Forge storage according to Atlassian's Forge data retention.

Questions: open an issue at https://github.com/Etherstrings/landed-forge/issues
