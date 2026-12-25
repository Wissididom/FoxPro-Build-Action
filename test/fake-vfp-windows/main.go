// Stand-in for vfp9.exe, used by the Windows job as long as the real one is not available.
// It checks that it was started correctly and reports success without building anything.
package main

import (
	"os"
	"strings"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}

func main() {
	if len(os.Args) != 3 || os.Args[1] != "-T" || os.Args[2] != "-Cconfig.fpw" {
		panic("unexpected arguments: " + strings.Join(os.Args[1:], " "))
	}
	config, err := os.ReadFile("config.fpw")
	check(err)
	_, err = os.Stat(strings.Split(string(config), `"`)[1]) // COMMAND=DO "<program>"
	check(err)
	_, err = os.Stat(os.Getenv("FOXPRO_BUILD_PROJECT"))
	check(err)
	check(os.WriteFile(os.Getenv("FOXPRO_BUILD_OUTPUT"), []byte("stand-in"), 0o644))
	check(os.WriteFile(os.Getenv("FOXPRO_BUILD_RESULT"), []byte("OK"), 0o644))
}
