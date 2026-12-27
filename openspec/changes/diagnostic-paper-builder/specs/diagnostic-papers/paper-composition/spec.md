# Spec Delta

## Purpose

Lets a superadmin build a diagnostic paper from the approved questions of several levels, adjust it question by question, and keep it for reprinting.

## ADDED Requirements

### Requirement: Only superadmins can use diagnostic papers
The system SHALL allow only superadmins to list, open, create, change, preview, download or delete diagnostic papers.

#### Scenario: Another role is refused
- **WHEN** a signed-in teacher requests the list of diagnostic papers
- **THEN** the request is refused and no paper data is returned

### Requirement: A paper is started from chosen levels
The system SHALL let the superadmin choose one or more levels from 19 to 60 and a number of questions for each, and SHALL fill the paper with that many different questions per level, in level order. The default SHALL be one question per level.

#### Scenario: Three levels
- **WHEN** the superadmin picks levels 19, 20 and 25 with 2 questions each
- **THEN** the paper holds 6 questions, ordered 19, 19, 20, 20, 25, 25

#### Scenario: Level outside the range
- **WHEN** a request asks for a question from level 61
- **THEN** it is rejected with a message naming level 61

### Requirement: Questions come only from approved written sources
The system SHALL take a level's questions from its approved layouts. When the level has no approved written layout, it SHALL use the level's approved question-bank templates. It SHALL NOT use drafts, deleted templates or observation-only questions.

#### Scenario: Level with an approved layout
- **WHEN** a question is added for a level that has an approved written layout
- **THEN** the question uses that layout

#### Scenario: Level without a layout
- **WHEN** a question is added for a level that has only approved question-bank templates
- **THEN** the question comes from one of those templates

### Requirement: Every level has ready-made templates
The Template Builder SHALL offer at least one ready-made template for every level from 19 to 60. A ready-made template SHALL NOT be printed until a superadmin saves and approves it.

#### Scenario: Approve a ready-made template
- **WHEN** the superadmin opens a ready-made template for level 30 and approves it
- **THEN** questions for level 30 can be added to a paper

### Requirement: Shortfalls are reported
When a level cannot supply the number of different questions asked for, the system SHALL add those it can and SHALL tell the superadmin which level fell short and by how many.

#### Scenario: Level has no printable question
- **WHEN** the superadmin picks a level with only observation-only questions
- **THEN** no question is added for it and the screen names that level as having nothing to print

### Requirement: Questions can be arranged
The system SHALL let the superadmin reorder, remove, and add questions in a paper, by mouse and by keyboard. Question numbers SHALL always follow the current order.

#### Scenario: Moving a question
- **WHEN** the superadmin moves question 5 to the top
- **THEN** it becomes question 1 and the others are renumbered

### Requirement: A question can be swapped
The system SHALL let the superadmin replace one question with a different question from the same level, leaving every other question unchanged.

#### Scenario: Swap
- **WHEN** the superadmin swaps question 3
- **THEN** question 3 changes to another question from the same level that is not already in the paper

#### Scenario: Nothing else available
- **WHEN** the level has no other different question
- **THEN** the question stays as it was and a message says so

### Requirement: A saved paper keeps its exact questions
The system SHALL save a paper with the exact wording, numbers, pictures and answers shown. Later changes to a layout or question-bank template SHALL NOT change a saved paper.

#### Scenario: Template edited after saving
- **WHEN** a layout used by a saved paper is edited, and the paper is opened again
- **THEN** the paper shows the same question and answer as when it was saved

### Requirement: Papers are validated on save
A saved paper SHALL have a name, 1 to 40 questions, and no repeated question. An invalid paper SHALL be refused with a message for each problem.

#### Scenario: Missing name
- **WHEN** the superadmin saves a paper with no name
- **THEN** it is not saved and the message asks for a name

### Requirement: Answers cannot be altered through saving
The system SHALL save only questions that it generated itself, and SHALL refuse a paper containing a question whose content was changed outside the system.

#### Scenario: Edited answer
- **WHEN** a save request contains a generated question with a different answer
- **THEN** the save is refused

### Requirement: Papers can be deleted
The system SHALL let the superadmin delete a saved paper after confirming. A deleted paper SHALL no longer be listed, opened or downloaded.

#### Scenario: Delete
- **WHEN** the superadmin confirms deletion of a paper
- **THEN** it disappears from the list
