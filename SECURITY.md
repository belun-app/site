# Security policy

## Supported versions

Only the site that runs on belun.app, built from the latest commit on `main`, gets fixes.

## Scope

In scope and welcome:

- a tool that sends a file, text or anything typed into it off the device when its page says
  it works locally, or sends more than its entry on
  [What is sent to the server](https://belun.app/privacy/server/) says;
- cross-site scripting or HTML injection through a file, a pasted text, a shared link
  (`#…` fragments such as Secret Santa or user-agent links) or an embed widget;
- an embed widget that leaks data to the page that frames it, or a page other than the
  widgets that another site can frame;
- analytics that load before consent, or after a refusal, or that receive the content of a
  tool;
- a file that makes a tool hang the page or exhaust memory in a way a size limit should
  have stopped.

Out of scope: the API server (report those at
[github.com/belun-app/api](https://github.com/belun-app/api/security/advisories/new)), the
hosting and CDN providers, and findings that need a compromised browser or device.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub's private vulnerability reporting:
open the **Security** tab of this repository and choose **Report a vulnerability** (direct
link: <https://github.com/belun-app/site/security/advisories/new>).

Do not open a public issue for a security problem.

You should get a first reply within 7 days. Once a fix is live, the advisory is published with
credit to the reporter unless you ask otherwise.
