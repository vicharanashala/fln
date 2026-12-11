# Spec Delta

## Purpose

Keeps the parts of FLN v2 independent, so that changing one part does not break another, and reports any change that would join them.

## ADDED Requirements

### Requirement: The full check enforces modularity
The full check SHALL include the module check and MUST fail when the module check finds a problem.

#### Scenario: Code that follows the rules
- **WHEN** a developer runs the full check on code with no module problem
- **THEN** the module check passes and says so

#### Scenario: Code that breaks a rule
- **WHEN** a developer runs the full check on code with a module problem
- **THEN** the full check fails
- **AND** the message names the importing file, the imported file and the rule that was broken

#### Scenario: Several problems
- **WHEN** the code has more than one module problem
- **THEN** the message lists all of them

### Requirement: No circular dependencies
Source files MUST NOT depend on each other in a circle, directly or through other files.

#### Scenario: Two files import each other
- **WHEN** one file imports a second file that imports the first
- **THEN** the module check fails and shows the circle

#### Scenario: A longer circle
- **WHEN** three or more files import each other in a circle
- **THEN** the module check fails and shows the circle

### Requirement: Apps are independent of each other
The web app and the API MUST NOT import each other's files. Shared packages MUST NOT import files from either app.

#### Scenario: The web app imports an API file
- **WHEN** a web app file imports a file of the API
- **THEN** the module check fails

#### Scenario: A package imports an app file
- **WHEN** a shared package imports a file of the web app or the API
- **THEN** the module check fails

### Requirement: Packages are used through their public entries
Code outside a package MUST import only the entries that the package makes public.

#### Scenario: Reaching inside a package
- **WHEN** an app imports a package's file by its folder path
- **THEN** the module check fails

#### Scenario: Using a public entry
- **WHEN** an app imports a package by its name, or an entry that the package makes public
- **THEN** the module check passes

### Requirement: Lower layers do not depend on higher ones
API services and shared API files MUST NOT depend on API routes, and screens MUST NOT depend on the app shell. The file that assembles the API is the only one that may load routes.

#### Scenario: A shared API file imports a route
- **WHEN** an API file other than the one that assembles the API imports a route
- **THEN** the module check fails

#### Scenario: A screen imports the app shell
- **WHEN** a screen imports the app shell
- **THEN** the module check fails

### Requirement: Features are independent of each other
A feature folder MUST NOT import from another feature folder, and an API route MUST NOT import another route. Code outside a feature folder MUST import only that feature's public entry file. Shared pieces of today's screens are not feature folders and stay allowed.

#### Scenario: A feature imports another feature
- **WHEN** a file in one feature folder imports any file of another feature folder
- **THEN** the module check fails

#### Scenario: Reaching inside a feature
- **WHEN** code outside a feature folder imports a file other than its public entry
- **THEN** the module check fails

#### Scenario: Loading a feature
- **WHEN** the file that assembles the app imports a feature's public entry
- **THEN** the module check passes

#### Scenario: A route imports another route
- **WHEN** one API route imports another
- **THEN** the module check fails

#### Scenario: No feature folders yet
- **WHEN** the code has no feature folders
- **THEN** this rule reports no problem

### Requirement: Modularity fixes keep behaviour the same
Making existing code modular MUST NOT change what users see or what the API returns.

#### Scenario: Moving between screens
- **WHEN** a teacher prints, marks, or opens or imports a class
- **THEN** the app goes to the same screen as before

#### Scenario: Showing a band
- **WHEN** a teacher marks a child from 0 to 5 correct answers
- **THEN** the app shows Emerging for 0 to 1, Developing for 2 to 3 and Secure for 4 to 5
