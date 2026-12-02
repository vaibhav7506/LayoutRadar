# Permission justification

LayoutRadar does not request mandatory host access. HTTP and HTTPS access is optional. When the user presses **Scan layout**, Chrome requests access to that selected origin only; denial opens no scan window.

| Permission  | Why and when it is used                                                                              | Access and limitation                                                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `activeTab` | Activated when the user clicks LayoutRadar, allowing the extension to connect to that selected page. | Temporary access to the invoked tab; it cannot silently inspect unrelated tabs.                                                             |
| `scripting` | Injects the locally bundled content scanner after an explicit connection test or scan.               | Only the selected tab or its extension-managed scan copy is targeted. No page-provided or remotely hosted code is executed.                 |
| `storage`   | Saves local product settings and bounded scan history.                                               | Data stays in the browser and is never synced or transmitted; users can delete one session or clear all history.                            |
| `sidePanel` | Opens the native Chrome side panel as the product interface.                                         | It does not grant website data access.                                                                                                      |
| `tabs`      | Identifies the selected tab and coordinates one temporary scan window, closure, and navigation.      | The extension does not scan or collect from unrelated tabs. Phase 10 will re-audit whether narrower APIs can satisfy all shipping behavior. |

The initial release does not request `debugger`, cookies, browsing history, downloads, clipboard, or `<all_urls>` as mandatory access.
