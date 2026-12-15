# Spec Delta

## Purpose

Turns a child's scanned paper into a checked result for each level, recorded only after the teacher confirms it.

## ADDED Requirements

### Requirement: A child's paper is scanned and checked
The system SHALL read the uploaded pages for one student of the teacher's school, and SHALL show each reading beside the saved answer for the teacher to confirm or correct.

#### Scenario: Student of another school
- **WHEN** a teacher tries to scan a paper for a student of another school
- **THEN** the request is refused

### Requirement: Each level is judged
A level SHALL be Secure when at least 80% of its questions are correct, and otherwise Not yet. It SHALL be Check while any of its questions still needs marking by hand and could change the outcome.

#### Scenario: One question for a level
- **WHEN** the only question for level 24 is wrong or blank
- **THEN** level 24 is Not yet

### Requirement: The next level is suggested
The suggested level SHALL be the lowest level that is Not yet. When every level on the paper is Secure, it SHALL be the level after the highest one on the paper, up to 46.

#### Scenario: Two levels wrong
- **WHEN** levels 24 and 31 are Not yet and all others are Secure
- **THEN** level 24 is suggested

#### Scenario: Everything right up to level 46
- **WHEN** every level is Secure and the highest is 46
- **THEN** the result says the child has finished Balvatika, and the level stays 46

### Requirement: Nothing is recorded before the teacher confirms
The system SHALL NOT change a student before the teacher confirms. The teacher SHALL be able to choose a different level when confirming. Confirming SHALL update the level, its history and the student's report once, however often it is repeated.

#### Scenario: Teacher leaves without confirming
- **WHEN** a paper is scanned and the teacher closes the page
- **THEN** the student's level is unchanged, and the scan can be reopened

#### Scenario: Double click
- **WHEN** confirm is sent twice
- **THEN** one report and one history entry exist

### Requirement: Uploaded pages are not kept
The system SHALL NOT store the uploaded pages.

#### Scenario: After scanning
- **WHEN** a scan is saved
- **THEN** it holds the readings and results but no image

### Requirement: Teachers know where pages are sent
Teacher scans SHALL use the reader configured for the server, and the screen SHALL name it. When it is Google, the screen SHALL say that only made-up papers may be uploaded. A teacher SHALL NOT be able to choose another reader.

#### Scenario: Server set to Google
- **WHEN** the server reads scans with Google and a teacher opens the scan screen
- **THEN** the warning is shown before any page can be uploaded
