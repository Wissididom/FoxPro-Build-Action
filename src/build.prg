* Runs inside vfp9.exe, started by main.js with SCREEN=OFF.
* Parameters arrive as environment variables, so no path is ever
* interpreted as FoxPro code. The outcome is written to a result file,
* because the exit code of vfp9.exe says nothing about the build.
LOCAL lcProject, lcOutput, lcType, lcRecompile, lcFoxBin2Prg, lcResultFile
LOCAL lcResult, loException

SET TALK OFF
SET SAFETY OFF
SET NOTIFY OFF
SET RESOURCE OFF
SET CPDIALOG OFF

lcProject    = GETENV("FOXPRO_BUILD_PROJECT")
lcOutput     = GETENV("FOXPRO_BUILD_OUTPUT")
lcType       = GETENV("FOXPRO_BUILD_TYPE")
lcRecompile  = IIF(GETENV("FOXPRO_BUILD_RECOMPILE") == "1", "RECOMPILE", "")
lcFoxBin2Prg = GETENV("FOXPRO_BUILD_FOXBIN2PRG")
lcResultFile = GETENV("FOXPRO_BUILD_RESULT")
lcResult     = "OK"

TRY
	SET DEFAULT TO (JUSTPATH(m.lcProject))

	IF NOT EMPTY(m.lcFoxBin2Prg)
		* "*" = the project and all files in it, "1" = no error dialogs / no progress window
		DO (m.lcFoxBin2Prg) WITH FORCEEXT(m.lcProject, "pj2"), "*", "", .F., "1", "0", "1"
		IF PEMSTATUS(_SCREEN, "ExitCode", 5) AND NOT EMPTY(_SCREEN.ExitCode)
			ERROR "FoxBin2Prg failed with code " + TRANSFORM(_SCREEN.ExitCode)
		ENDIF
		SET DEFAULT TO (JUSTPATH(m.lcProject))
	ENDIF

	DO CASE
	CASE m.lcType == "exe"
		BUILD EXE (m.lcOutput) FROM (m.lcProject) &lcRecompile.
	CASE m.lcType == "app"
		BUILD APP (m.lcOutput) FROM (m.lcProject) &lcRecompile.
	CASE m.lcType == "dll"
		BUILD DLL (m.lcOutput) FROM (m.lcProject) &lcRecompile.
	CASE m.lcType == "mtdll"
		BUILD MTDLL (m.lcOutput) FROM (m.lcProject) &lcRecompile.
	ENDCASE
CATCH TO loException
	lcResult = "FoxPro error " + TRANSFORM(m.loException.ErrorNo) + ": " + m.loException.Message + ;
		" (" + m.loException.Procedure + ", line " + TRANSFORM(m.loException.LineNo) + ")"
ENDTRY

STRTOFILE(m.lcResult, m.lcResultFile)
QUIT
