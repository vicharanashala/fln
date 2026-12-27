# Spec Delta

## Purpose

Lets a Balvatika teacher make printable papers from the templates the superadmin has approved, for the levels the teacher chooses.

## ADDED Requirements

### Requirement: Teachers make papers from chosen levels
The system SHALL let a teacher choose levels from 19 to 46 and a number of questions for each, and preview, arrange, save and download the paper and its answer key.

#### Scenario: Five levels
- **WHEN** a teacher picks levels 19 to 23 with 2 questions each
- **THEN** the paper has 10 questions from approved templates, in level order

### Requirement: Template changes reach teachers at once
New questions SHALL always be drawn from the templates approved at that moment. Saved papers SHALL NOT change.

#### Scenario: Superadmin changes a template
- **WHEN** the superadmin changes and approves a level 20 template
- **THEN** the next paper any teacher makes uses the changed template, and papers saved earlier still match their answer keys

### Requirement: Teachers see only their own school's papers
A teacher SHALL see and use papers made by teachers of their school, and SHALL change or delete only their own. Superadmin papers SHALL be offered to all teachers as read-only.

#### Scenario: Another school
- **WHEN** a teacher opens the address of another school's paper
- **THEN** the request is refused

### Requirement: Teachers cannot change templates
The system SHALL refuse any attempt by a teacher to create, change or approve a template.

#### Scenario: Teacher calls the template route
- **WHEN** a teacher tries to save a template
- **THEN** the request is refused
